package expo.modules.kinetracamera

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraConstrainedHighSpeedCaptureSession
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.media.MediaCodec
import android.media.MediaRecorder
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.Log
import android.util.Range
import android.util.Size
import android.view.Surface
import android.view.TextureView
import java.io.File

/**
 * 120 / 240 fps capture through a Camera2 constrained high-speed session (ticket 23). CameraX 1.6
 * finds no high-speed profile on the Pixel 9 Pro although Camera2 offers 240 fps on the back
 * cameras, so this path talks to Camera2 directly: preview on a TextureView, video through a
 * persistent encoder surface fed to a MediaRecorder per clip (real-time file, not slow motion).
 */
class HighSpeedSession(
  private val context: Context,
  private val textureView: TextureView,
  private val cameraId: String,
  private val size: Size,
  private val fps: Int,
  /** Record sound with the clips (decided when the session opens: the encoder is prepared ahead). */
  private val audio: Boolean,
  private val onLight: (exposureNs: Long, iso: Int) -> Unit,
  private val onReady: () -> Unit,
  private val onError: (String) -> Unit,
) {
  private val thread = HandlerThread("kinetra-highspeed").apply { start() }
  private val handler = Handler(thread.looper)
  private val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
  private val sensorOrientation =
    manager.getCameraCharacteristics(cameraId).get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 90
  private val recorderSurface: Surface = MediaCodec.createPersistentInputSurface()
  private var previewSurface: Surface? = null
  private var device: CameraDevice? = null
  private var session: CameraConstrainedHighSpeedCaptureSession? = null
  private var recorder: MediaRecorder? = null
  /**
   * Prepared, not started: keeps a consumer on the encoder surface at all times. With nobody
   * reading that surface, the Pixel HAL stalls on it and its watchdog kills the camera service.
   */
  private var standby: MediaRecorder? = null
  private var standbyFile: File? = null
  private val maxDurationStop = Runnable { finishRecording() }
  private var recordDone: ((File?, String?) -> Unit)? = null
  private var recordFile: File? = null
  private var lastLightMs = 0L
  @Volatile private var closed = false

  fun open() {
    // TextureView resets the buffer size to its own size on every layout: a high-speed session
    // needs every output at the high-speed size (1920×1080), or the Pixel HAL stalls and dies.
    textureView.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
      override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
        st.setDefaultBufferSize(size.width, size.height)
        handler.post { start(st) }
      }
      override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) {
        st.setDefaultBufferSize(size.width, size.height)
        applyTransform()
      }
      override fun onSurfaceTextureDestroyed(st: SurfaceTexture) = true
      override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}
    }
    if (textureView.isAvailable) {
      val st = textureView.surfaceTexture!!
      st.setDefaultBufferSize(size.width, size.height)
      handler.post { start(st) }
    }
  }

  /** Fill the view (crop), content upright in portrait. */
  fun applyTransform() {
    textureView.post {
      val vw = textureView.width.toFloat()
      val vh = textureView.height.toFloat()
      if (vw <= 0 || vh <= 0) return@post
      val portrait = sensorOrientation % 180 != 0
      val cw = if (portrait) size.height.toFloat() else size.width.toFloat()
      val ch = if (portrait) size.width.toFloat() else size.height.toFloat()
      val scale = maxOf(vw / cw, vh / ch)
      val m = Matrix()
      m.setScale(cw * scale / vw, ch * scale / vh, vw / 2, vh / 2)
      textureView.setTransform(m)
    }
  }

  @SuppressLint("MissingPermission")
  private fun start(st: SurfaceTexture) {
    if (closed) return
    st.setDefaultBufferSize(size.width, size.height)
    previewSurface = Surface(st)
    applyTransform()
    // The encoder surface must have its final size and format before the session is created.
    try {
      prepareStandby()
    } catch (e: Exception) {
      fail("Encodeur ${size.width}×${size.height} à $fps fps refusé : ${e.message}")
      return
    }
    openCamera(6)
  }

  @SuppressLint("MissingPermission")
  private fun openCamera(retries: Int) {
    if (closed) return
    try {
      manager.openCamera(cameraId, object : CameraDevice.StateCallback() {
        override fun onOpened(d: CameraDevice) {
          if (closed) { d.close(); return }
          device = d
          // TextureView resets the buffer size to its own size on layout, on the main thread:
          // set the size and create the session in the same main-thread step so nothing interleaves.
          textureView.post {
            if (closed || device !== d) return@post
            try {
              createSession(d)
            } catch (e: Exception) {
              fail("Session $fps fps refusée : ${e.message}")
            }
          }
        }
        override fun onDisconnected(d: CameraDevice) { d.close(); device = null }
        override fun onClosed(d: CameraDevice) { signalClosed() }
        override fun onError(d: CameraDevice, error: Int) {
          d.close()
          device = null
          // CameraX may still be releasing the camera we just switched away from.
          if (retries > 0 && !closed) handler.postDelayed({ openCamera(retries - 1) }, 300)
          else fail("Caméra rapide indisponible (erreur $error)")
        }
      }, handler)
    } catch (e: Exception) {
      if (retries > 0 && !closed) handler.postDelayed({ openCamera(retries - 1) }, 300)
      else fail("Caméra rapide indisponible : ${e.message}")
    }
  }

  @Suppress("DEPRECATION")
  private fun createSession(d: CameraDevice) {
    val preview = previewSurface ?: return
    textureView.surfaceTexture?.setDefaultBufferSize(size.width, size.height)
    d.createConstrainedHighSpeedCaptureSession(listOf(preview, recorderSurface), object : CameraCaptureSession.StateCallback() {
      override fun onConfigured(s: CameraCaptureSession) {
        if (closed) { s.close(); return }
        session = s as CameraConstrainedHighSpeedCaptureSession
        repeat(listOf(preview))
        onReady()
      }
      override fun onConfigureFailed(s: CameraCaptureSession) = fail("Session $fps fps refusée par la caméra")
      // No capture in flight any more: closing now needs no HAL flush.
      override fun onReady(s: CameraCaptureSession) { if (closed) drained?.run() }
    }, handler)
  }

  private fun repeat(targets: List<Surface>) {
    val s = session ?: return
    val d = device ?: return
    val req = d.createCaptureRequest(CameraDevice.TEMPLATE_RECORD).apply {
      targets.forEach { addTarget(it) }
      set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, Range(fps, fps))
    }
    s.setRepeatingBurst(s.createHighSpeedRequestList(req.build()), lightCallback, handler)
  }

  private val lightCallback = object : CameraCaptureSession.CaptureCallback() {
    override fun onCaptureCompleted(s: CameraCaptureSession, r: CaptureRequest, result: TotalCaptureResult) {
      val now = SystemClock.elapsedRealtime()
      if (now - lastLightMs < 500) return
      val exp = result.get(CaptureResult.SENSOR_EXPOSURE_TIME) ?: return
      val iso = result.get(CaptureResult.SENSOR_SENSITIVITY) ?: return
      lastLightMs = now
      onLight(exp, iso)
    }
  }

  private fun newRecorder(file: File, audio: Boolean, maxMs: Int): MediaRecorder {
    @Suppress("DEPRECATION")
    val mr = if (android.os.Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
    if (audio) mr.setAudioSource(MediaRecorder.AudioSource.CAMCORDER)
    mr.setVideoSource(MediaRecorder.VideoSource.SURFACE)
    mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
    mr.setOutputFile(file.absolutePath)
    mr.setVideoEncodingBitRate(minOf(80_000_000, (size.width.toLong() * size.height * fps / 10).toInt()))
    mr.setVideoFrameRate(fps)
    mr.setVideoSize(size.width, size.height)
    mr.setVideoEncoder(MediaRecorder.VideoEncoder.H264)
    if (audio) {
      mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      mr.setAudioSamplingRate(48_000)
      mr.setAudioEncodingBitRate(128_000)
    }
    mr.setOrientationHint(sensorOrientation)
    mr.setInputSurface(recorderSurface)
    if (maxMs > 0) mr.setMaxDuration(maxMs)
    return mr
  }

  private fun prepareStandby() {
    val file = File(context.cacheDir, "kinetra-swing-${System.currentTimeMillis()}.mp4")
    val mr = newRecorder(file, audio, 0)
    try {
      mr.prepare()
    } catch (e: Exception) {
      mr.release()
      throw e
    }
    standby = mr
    standbyFile = file
  }

  /** Starts a clip; `done(file, error)` is called once, on the camera thread. */
  fun startRecording(maxDurationS: Double, done: (File?, String?) -> Unit) {
    handler.post {
      val preview = previewSurface
      val mr = standby
      if (session == null || preview == null || recorder != null || mr == null) {
        done(null, "Caméra rapide pas prête")
        return@post
      }
      try {
        standby = null
        recorder = mr
        recordFile = standbyFile
        recordDone = done
        repeat(listOf(preview, recorderSurface))
        mr.start()
        if (maxDurationS > 0) handler.postDelayed(maxDurationStop, (maxDurationS * 1000).toLong())
      } catch (e: Exception) {
        recorder = null
        recordDone = null
        mr.release()
        repeat(listOf(preview))
        try { prepareStandby() } catch (_: Exception) {}
        done(null, "Enregistrement $fps fps impossible : ${e.message}")
      }
    }
  }

  fun stopRecording() {
    handler.post { finishRecording() }
  }

  private fun finishRecording() {
    val mr = recorder ?: return
    handler.removeCallbacks(maxDurationStop)
    // Stop feeding the encoder first, then finalize the file and get the next encoder ready.
    previewSurface?.let { repeat(listOf(it)) }
    recorder = null
    var err: String? = null
    try { mr.stop() } catch (e: Exception) { err = "Clip trop court ou illisible" }
    mr.release()
    if (!closed) {
      try { prepareStandby() } catch (e: Exception) { Log.w(TAG, "encodeur suivant", e) }
    }
    val cb = recordDone
    recordDone = null
    cb?.invoke(if (err == null) recordFile else null, err)
  }

  private fun fail(message: String) {
    Log.e(TAG, message)
    onError(message)
  }

  private var closedCallback: (() -> Unit)? = null
  private var drained: Runnable? = null

  private fun signalClosed() {
    val cb = closedCallback ?: return
    closedCallback = null
    handler.removeCallbacks(maxDurationStop)
    // The camera no longer produces frames: the encoders and surfaces can go.
    recorder?.let { try { it.stop() } catch (_: Exception) {}; it.release() }
    recorder = null
    recordDone?.invoke(null, "Caméra fermée")
    recordDone = null
    standby?.release()
    standby = null
    standbyFile?.delete()
    previewSurface?.release()
    recorderSurface.release()
    thread.quitSafely()
    cb()
  }

  /**
   * Closes the camera and calls `onClosed` once the device is really released. Opening the same
   * camera before that (CameraX evicting this session mid-flush) hangs the Pixel camera HAL until
   * its watchdog kills it, with an app freeze on top. The encoder stays attached until then.
   */
  fun close(onClosed: () -> Unit = {}) {
    closed = true
    handler.post {
      closedCallback = onClosed
      val s = session
      if (s == null) {
        closeDevice()
        return@post
      }
      // Closing with captures in flight makes the Pixel HAL flush a high-speed batch, which hangs
      // until its watchdog kills the camera service. Stop the burst, let it drain, then close.
      val next = Runnable {
        drained = null
        handler.removeCallbacksAndMessages(DRAIN_TOKEN)
        closeDevice()
      }
      drained = next
      try { s.stopRepeating() } catch (_: Exception) { next.run(); return@post }
      handler.postAtTime(next, DRAIN_TOKEN, SystemClock.uptimeMillis() + 800)
    }
  }

  private fun closeDevice() {
    if (closedCallback == null) return
    try { session?.close() } catch (_: Exception) {}
    session = null
    val d = device
    device = null
    if (d != null) d.close() else signalClosed()
    // Never block the next camera forever if the HAL does not answer.
    handler.postDelayed({ signalClosed() }, 2000)
  }

  companion object {
    private const val TAG = "KinetraHighSpeed"
    private val DRAIN_TOKEN = Any()

    /** Read once per camera: static characteristics, but unreadable while the camera service restarts. */
    private val modesCache = mutableMapOf<String, List<Pair<Int, Size>>>()

    fun modesKnown(cameraId: String) = synchronized(modesCache) { cameraId in modesCache }

    /** 120 / 240 fps modes of a Camera2 camera id: (fps, size) with a fixed range. */
    fun modes(context: Context, cameraId: String): List<Pair<Int, Size>> {
      synchronized(modesCache) { modesCache[cameraId]?.let { return it } }
      return try {
        val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val c = cm.getCameraCharacteristics(cameraId)
        val hs = c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES)
          ?.contains(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_CONSTRAINED_HIGH_SPEED_VIDEO) == true
        val map = c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
        val list = if (!hs || map == null) emptyList()
        else map.highSpeedVideoSizes.flatMap { s ->
          map.getHighSpeedVideoFpsRangesFor(s).filter { it.lower == it.upper && it.upper > 60 }.map { it.upper to s }
        }.distinct()
        synchronized(modesCache) { modesCache[cameraId] = list }
        list
      } catch (e: Exception) {
        Log.w(TAG, "modes rapides illisibles pour la caméra $cameraId", e)
        emptyList()
      }
    }
  }
}
