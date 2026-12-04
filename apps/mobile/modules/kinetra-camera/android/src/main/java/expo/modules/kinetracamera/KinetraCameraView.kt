package expo.modules.kinetracamera

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import android.util.Range
import android.view.TextureView
import android.view.View
import androidx.annotation.OptIn
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.Camera2Interop
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Camera
import androidx.camera.core.CameraInfo
import androidx.camera.core.CameraSelector
import androidx.camera.core.DynamicRange
import androidx.camera.core.Preview
import androidx.camera.core.SessionConfig
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.HighSpeedVideoSessionConfig
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import kotlin.concurrent.thread

class KinetraCameraView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onCameraReady by EventDispatcher()
  private val onModes by EventDispatcher()
  private val onLight by EventDispatcher()
  private val onCameraError by EventDispatcher()

  var facing = "back"
  var zoom = 1f
  var fps = 0
  var quality = "FHD"
  var highSpeed = false
  var torch = false
  var mute = false
  var active = true

  private val previewView = PreviewView(context).apply {
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    scaleType = PreviewView.ScaleType.FILL_CENTER
  }
  // Preview of the Camera2 high-speed path (120 / 240 fps), hidden otherwise.
  private val textureView = TextureView(context).apply { visibility = View.GONE }
  private var highSpeedSession: HighSpeedSession? = null
  private var highSpeedRecording = false
  private var backCameraId: String? = null
  private var provider: ProcessCameraProvider? = null
  private var camera: Camera? = null
  private var recorder: Recorder? = null
  private var recording: Recording? = null
  private var boundSignature: String? = null
  private var modesSentFor: String? = null
  private var lastLightMs = 0L
  private var released = false

  // PreviewView adds its TextureView only once the camera streams; React Native ignores that
  // child's requestLayout, so it would stay 0×0 (black preview). Let Android lay it out.
  override val shouldUseAndroidLayout = true

  init {
    addView(previewView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    addView(textureView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  // React Native lays out this view; the PreviewView child must follow by hand.
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    val w = right - left
    val h = bottom - top
    previewView.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
    previewView.layout(0, 0, w, h)
    textureView.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
    textureView.layout(0, 0, w, h)
    highSpeedSession?.applyTransform()
  }

  override fun onViewAdded(child: View?) {
    super.onViewAdded(child)
    if (child != null && child !== previewView && child !== textureView) child.bringToFront()
  }

  /**
   * CameraX follows the activity lifecycle by itself; the Camera2 high-speed session must be
   * drained and closed by hand when the app leaves the screen, or the camera service closes it
   * abruptly and the Pixel HAL hangs on the flush.
   */
  private val lifecycleObserver = androidx.lifecycle.LifecycleEventObserver { _, event ->
    when (event) {
      androidx.lifecycle.Lifecycle.Event.ON_PAUSE -> if (highSpeedSession != null) {
        removeCallbacks(rebind)
        boundSignature = null
        closeHighSpeed {}
      }
      androidx.lifecycle.Lifecycle.Event.ON_RESUME -> applyProps()
      else -> {}
    }
  }
  private var observedLifecycle: androidx.lifecycle.Lifecycle? = null

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val lc = (appContext.currentActivity as? LifecycleOwner)?.lifecycle ?: return
    if (observedLifecycle !== lc) {
      observedLifecycle?.removeObserver(lifecycleObserver)
      lc.addObserver(lifecycleObserver)
      observedLifecycle = lc
    }
  }

  fun applyProps() {
    if (released) return
    val paused = observedLifecycle?.currentState?.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED) == false
    if (paused && highSpeed && fps > 60) return
    if (!active) {
      unbind()
      return
    }
    val signature = "$facing|$fps|$quality|$highSpeed"
    if (signature != boundSignature && recording == null && !highSpeedRecording) {
      // Props often change in bursts (modes, then light): switching the camera back and forth
      // between CameraX and the Camera2 high-speed session faster than that crashed the camera HAL.
      removeCallbacks(rebind)
      postDelayed(rebind, REBIND_DELAY_MS)
    } else {
      applyZoomAndTorch()
    }
  }

  private val rebind = Runnable {
    if (released || !active || recording != null || highSpeedRecording) return@Runnable
    // A camera is still closing: the latest props are applied once it is done.
    if (switching) return@Runnable
    val signature = "$facing|$fps|$quality|$highSpeed"
    if (signature == boundSignature) return@Runnable
    if (highSpeed && fps > 60 && facing == "back") bindHighSpeed(signature) else bind(signature)
  }

  /** True while a camera is being released before the next one opens. */
  private var switching = false

  /** Runs `then` on the main thread once the previous camera is fully closed, then re-applies props. */
  private fun afterClose(closeIt: ((() -> Unit) -> Unit), then: () -> Unit) {
    switching = true
    closeIt {
      post {
        switching = false
        if (released) return@post
        then()
        applyProps()
      }
    }
  }

  /** Closes the high-speed session, if any, and waits for the device to be released. */
  private fun closeHighSpeed(done: () -> Unit) {
    val hs = highSpeedSession
    highSpeedSession = null
    highSpeedRecording = false
    textureView.visibility = View.GONE
    previewView.visibility = View.VISIBLE
    // HighSpeedSession reports from its camera thread; CameraX only accepts the main thread.
    if (hs == null) done() else hs.close { post { done() } }
  }

  /** Unbinds CameraX and waits until its camera reports CLOSED (or 1.5 s). */
  private fun closeCameraX(p: ProcessCameraProvider, done: () -> Unit) {
    val cam = camera
    val owner = appContext.currentActivity as? LifecycleOwner
    p.unbindAll()
    camera = null
    recorder = null
    if (cam == null || owner == null) { done(); return }
    var fired = false
    val fire = { if (!fired) { fired = true; done() } }
    val state = cam.cameraInfo.cameraState
    val obs = object : androidx.lifecycle.Observer<androidx.camera.core.CameraState> {
      override fun onChanged(value: androidx.camera.core.CameraState) {
        if (value.type == androidx.camera.core.CameraState.Type.CLOSED) {
          state.removeObserver(this)
          fire()
        }
      }
    }
    state.observe(owner, obs)
    postDelayed({ state.removeObserver(obs); fire() }, 1500)
  }

  private fun applyZoomAndTorch() {
    val cam = camera ?: return
    val zs = cam.cameraInfo.zoomState.value
    val ratio = if (zs != null) zoom.coerceIn(zs.minZoomRatio, zs.maxZoomRatio) else zoom
    cam.cameraControl.setZoomRatio(ratio)
    if (cam.cameraInfo.hasFlashUnit()) cam.cameraControl.enableTorch(torch)
  }

  private fun withProvider(block: (ProcessCameraProvider) -> Unit) {
    provider?.let { return block(it) }
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      try {
        val p = future.get()
        provider = p
        if (!released) block(p)
      } catch (e: Exception) {
        error("Caméra indisponible : ${e.message}")
      }
    }, ContextCompat.getMainExecutor(context))
  }

  private fun selector() = if (facing == "front") CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA

  @OptIn(ExperimentalCamera2Interop::class)
  private fun bind(signature: String) {
    if (highSpeedSession != null) {
      afterClose({ done -> closeHighSpeed(done) }) { bind(signature) }
      return
    }
    withProvider { p ->
      val owner = appContext.currentActivity as? LifecycleOwner
      if (owner == null) {
        error("Activité Android indisponible")
        return@withProvider
      }
      try {
        val sel = selector()
        val info = p.getCameraInfo(sel)
        sendModes(info)

        val previewBuilder = Preview.Builder()
        Camera2Interop.Extender(previewBuilder).setSessionCaptureCallback(lightCallback)
        val preview = previewBuilder.build().also { it.surfaceProvider = previewView.surfaceProvider }
        val q = qualityOf(quality)
        val rec = Recorder.Builder()
          .setQualitySelector(QualitySelector.from(q, FallbackStrategy.lowerQualityOrHigherThan(q)))
          .build()
        val vc = VideoCapture.withOutput(rec)

        var config: SessionConfig = if (highSpeed && fps > 60) {
          HighSpeedVideoSessionConfig(vc, preview, Range(fps, fps), false)
        } else {
          SessionConfig.Builder(preview, vc).apply { if (fps > 0) setFrameRateRange(Range(fps, fps)) }.build()
        }
        if (!info.isSessionConfigSupported(config)) {
          Log.w(TAG, "mode $signature non pris en charge, repli sans cadence imposée")
          config = SessionConfig.Builder(preview, vc).build()
        }
        p.unbindAll()
        camera = p.bindToLifecycle(owner, sel, config)
        camera?.cameraInfo?.cameraState?.observe(owner) { st ->
          st.error?.let { error("Caméra en erreur (code ${it.code})") }
        }
        recorder = rec
        boundSignature = signature
        applyZoomAndTorch()
        onCameraReady(mapOf("facing" to facing, "fps" to fps, "quality" to quality, "highSpeed" to highSpeed))
      } catch (e: Exception) {
        boundSignature = null
        Log.e(TAG, "bind $signature", e)
        error("La caméra n'a pas pu démarrer : ${e.message ?: e.javaClass.simpleName}")
      }
    }
  }

  @OptIn(ExperimentalCamera2Interop::class)
  private fun sendModes(info: CameraInfo) {
    if (facing == "back" && backCameraId == null) backCameraId = Camera2CameraInfo.from(info).cameraId
    if (modesSentFor == facing) return
    val modes = computeModes(info)
    // Camera2 unreadable for a moment (camera service restarting): send what we have, retry next bind.
    val complete = modes.isNotEmpty() &&
      (facing != "back" || backCameraId?.let { HighSpeedSession.modesKnown(it) } == true)
    modesSentFor = if (complete) facing else null
    onModes(mapOf("facing" to facing, "modes" to modes))
  }

  /** 120 / 240 fps: CameraX releases the camera, a Camera2 high-speed session takes it. */
  private fun bindHighSpeed(signature: String) {
    withProvider { p ->
      try {
        sendModes(p.getCameraInfo(CameraSelector.DEFAULT_BACK_CAMERA))
        val id = backCameraId ?: throw IllegalStateException("caméra arrière introuvable")
        val wantedHeight = when (quality) { "UHD" -> 2160; "HD" -> 720; else -> 1080 }
        val size = HighSpeedSession.modes(context, id)
          .filter { it.first == fps }
          .map { it.second }
          .minByOrNull { kotlin.math.abs(minOf(it.width, it.height) - wantedHeight) }
          ?: throw IllegalStateException("$fps fps non proposé par la caméra $id")
        if (camera != null || highSpeedSession != null) {
          // Release CameraX or the previous high-speed session completely before opening again.
          afterClose({ done -> closeHighSpeed { closeCameraX(p, done) } }) { bindHighSpeed(signature) }
          return@withProvider
        }
        previewView.visibility = View.GONE
        textureView.visibility = View.VISIBLE
        val hsRef = arrayOfNulls<HighSpeedSession>(1)
        val hs = HighSpeedSession(
          context, textureView, id, size, fps,
          audio = !mute &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED,
          onLight = { exp, iso -> post { onLight(mapOf("exposureNs" to exp.toDouble(), "iso" to iso)) } },
          onReady = { post { onCameraReady(mapOf("facing" to facing, "fps" to fps, "quality" to quality, "highSpeed" to true)) } },
          onError = { msg ->
            post {
              // The high-speed session died (camera busy, refused): back to regular capture.
              if (highSpeedSession === hsRef[0] && !highSpeedRecording) bind(signature)
              error("$msg. La caméra filme à 60 fps.")
            }
          },
        )
        hsRef[0] = hs
        highSpeedSession = hs
        boundSignature = signature
        hs.open()
      } catch (e: Exception) {
        Log.e(TAG, "high speed $signature", e)
        // Keep a working preview: regular capture at the best rate CameraX offers.
        bind(signature)
        error("$fps fps indisponible pour l'instant, la caméra filme à 60 fps.")
      }
    }
  }

  private fun unbind() {
    closeHighSpeed {}
    recording?.stop()
    provider?.unbindAll()
    camera = null
    recorder = null
    boundSignature = null
  }

  fun release() {
    released = true
    observedLifecycle?.removeObserver(lifecycleObserver)
    observedLifecycle = null
    removeCallbacks(rebind)
    unbind()
  }

  private fun error(message: String) {
    post { onCameraError(mapOf("message" to message)) }
  }

  private val lightCallback = object : CameraCaptureSession.CaptureCallback() {
    override fun onCaptureCompleted(session: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
      val now = SystemClock.elapsedRealtime()
      if (now - lastLightMs < 500) return
      val exposure = result.get(CaptureResult.SENSOR_EXPOSURE_TIME) ?: return
      val iso = result.get(CaptureResult.SENSOR_SENSITIVITY) ?: return
      lastLightMs = now
      post { onLight(mapOf("exposureNs" to exposure.toDouble(), "iso" to iso)) }
    }
  }

  /** Resolution × frame rate pairs this camera really records (regular ≤ 60 fps, high-speed > 60). */
  private fun computeModes(info: CameraInfo): List<Map<String, Any>> {
    val out = mutableListOf<Map<String, Any>>()
    val probePreview = Preview.Builder().build()
    try {
      val caps = Recorder.getVideoCapabilities(info)
      for (q in caps.getSupportedQualities(DynamicRange.SDR)) {
        val size = caps.getResolution(q, DynamicRange.SDR) ?: continue
        val vc = VideoCapture.withOutput(Recorder.Builder().setQualitySelector(QualitySelector.from(q)).build())
        val ranges = info.getSupportedFrameRateRanges(SessionConfig(listOf(probePreview, vc)))
        ranges.filter { it.lower == it.upper && it.upper in 24..60 }.map { it.upper }.toSortedSet().forEach { f ->
          out += mode(f, q, size.width, size.height, false)
        }
      }
    } catch (e: Exception) {
      Log.w(TAG, "modes normaux", e)
    }
    // 120 / 240 fps from Camera2 (CameraX finds no high-speed profile on the Pixel 9 Pro).
    if (facing == "back") {
      backCameraId?.let { id ->
        HighSpeedSession.modes(context, id).forEach { (f, size) ->
          val h = minOf(size.width, size.height)
          val q = when { h >= 2160 -> Quality.UHD; h >= 1080 -> Quality.FHD; h >= 720 -> Quality.HD; else -> Quality.SD }
          out += mode(f, q, size.width, size.height, true)
        }
      }
    }
    Log.i(TAG, "modes $facing: $out")
    return out
  }

  private fun mode(fps: Int, q: Quality, w: Int, h: Int, highSpeed: Boolean) =
    mapOf("fps" to fps, "quality" to nameOf(q), "width" to maxOf(w, h), "height" to minOf(w, h), "highSpeed" to highSpeed)

  @SuppressLint("MissingPermission")
  fun startRecording(maxDurationS: Double, promise: Promise) {
    highSpeedSession?.let { hs ->
      startHighSpeedRecording(hs, maxDurationS, promise)
      return
    }
    val rec = recorder
    if (rec == null) {
      promise.reject(CodedException("ERR_NOT_READY", "Caméra pas prête", null))
      return
    }
    if (recording != null) {
      promise.reject(CodedException("ERR_BUSY", "Enregistrement déjà en cours", null))
      return
    }
    val file = File(context.cacheDir, "kinetra-swing-${System.currentTimeMillis()}.mp4")
    val opts = FileOutputOptions.Builder(file).setDurationLimitMillis((maxDurationS * 1000).toLong()).build()
    val audioOk = !mute &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    var pending = rec.prepareRecording(context, opts)
    if (audioOk) pending = pending.withAudioEnabled()
    val startedAtMs = System.currentTimeMillis()
    val requested = fps
    recording = pending.start(ContextCompat.getMainExecutor(context)) { ev ->
      if (ev !is VideoRecordEvent.Finalize) return@start
      recording = null
      val stoppedAtMs = System.currentTimeMillis()
      val ok = ev.error == VideoRecordEvent.Finalize.ERROR_NONE ||
        ev.error == VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED ||
        ev.error == VideoRecordEvent.Finalize.ERROR_FILE_SIZE_LIMIT_REACHED ||
        ev.error == VideoRecordEvent.Finalize.ERROR_SOURCE_INACTIVE
      if (!ok || !file.exists()) {
        promise.reject(CodedException("ERR_RECORD", "Enregistrement échoué (${ev.error}) ${ev.cause?.message ?: ""}", ev.cause))
        return@start
      }
      resolveClip(file, startedAtMs, stoppedAtMs, requested, promise)
    }
  }

  fun stopRecording() {
    highSpeedSession?.stopRecording()
    recording?.stop()
  }

  private fun startHighSpeedRecording(hs: HighSpeedSession, maxDurationS: Double, promise: Promise) {
    if (highSpeedRecording) {
      promise.reject(CodedException("ERR_BUSY", "Enregistrement déjà en cours", null))
      return
    }
    val startedAtMs = System.currentTimeMillis()
    val requested = fps
    highSpeedRecording = true
    hs.startRecording(maxDurationS) { f, err ->
      post { highSpeedRecording = false }
      val stoppedAtMs = System.currentTimeMillis()
      if (f == null) {
        promise.reject(CodedException("ERR_RECORD", err ?: "Enregistrement échoué", null))
        return@startRecording
      }
      resolveClip(f, startedAtMs, stoppedAtMs, requested, promise)
    }
  }

  private fun resolveClip(file: File, startedAtMs: Long, stoppedAtMs: Long, requested: Int, promise: Promise) {
    thread(name = "kinetra-probe") {
      try {
        val pr = VideoProbe.probe(file)
        promise.resolve(
          mapOf(
            "uri" to Uri.fromFile(file).toString(),
            "startedAtMs" to startedAtMs.toDouble(),
            "stoppedAtMs" to stoppedAtMs.toDouble(),
            "requestedFps" to requested,
            "measuredFps" to pr.fps,
            "width" to pr.width,
            "height" to pr.height,
            "durationS" to pr.durationS,
            "hasAudio" to pr.hasAudio
          )
        )
      } catch (e: Exception) {
        promise.reject(CodedException("ERR_PROBE", "Vidéo illisible : ${e.message}", e))
      }
    }
  }

  companion object {
    private const val TAG = "KinetraCamera"
    private const val REBIND_DELAY_MS = 250L

    fun qualityOf(name: String): Quality = when (name) {
      "UHD" -> Quality.UHD
      "HD" -> Quality.HD
      "SD" -> Quality.SD
      else -> Quality.FHD
    }

    fun nameOf(q: Quality): String = when (q) {
      Quality.UHD -> "UHD"
      Quality.HD -> "HD"
      Quality.SD -> "SD"
      else -> "FHD"
    }
  }
}
