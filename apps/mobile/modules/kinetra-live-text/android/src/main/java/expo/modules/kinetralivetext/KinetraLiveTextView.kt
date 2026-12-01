package expo.modules.kinetralivetext

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.util.Size
import java.io.File
import java.io.FileOutputStream
import org.json.JSONArray
import org.json.JSONObject
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Camera preview + continuous ImageAnalysis (KEEP_ONLY_LATEST). No still capture, so the
 * preview never flickers. Each analysed frame gets a cheap sharpness score (variance of a
 * 4-neighbour Laplacian on a sub-sampled luma plane, REQ-BAG-002); only sharp frames are
 * sent to the bundled ML Kit Latin recognizer. Results are emitted as `onText`.
 *
 * Only the on-screen scan rectangle (`cropRect`, fractions of the view, plus a margin) is read,
 * upscaled so small engravings reach the size ML Kit reads well. Autofocus is pinned on that
 * rectangle every couple of seconds; the torch can be switched on for engraved metal.
 */
class KinetraLiveTextView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onText by EventDispatcher()
  private val onError by EventDispatcher()

  private val previewView = PreviewView(context).also {
    it.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    it.scaleType = PreviewView.ScaleType.FILL_CENTER
    addView(it, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }
  private val analysisExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
  private val busy = AtomicBoolean(false)
  private var provider: ProcessCameraProvider? = null
  private var preview: Preview? = null
  private var analysis: ImageAnalysis? = null
  private var camera: Camera? = null
  private var lastFocusMs = 0L
  private var active = false
  private var lastRunMs = 0L

  var minIntervalMs: Long = 350L
  var minSharpness: Double = 0.0
  /** Scan rectangle as fractions of the view: left, top, right, bottom. */
  var cropRect: List<Double> = listOf(0.1, 0.28, 0.9, 0.72)
  /**
   * Dev-only scan recording: every analysed frame (full upright frame + OCR crop as JPEG) and
   * what ML Kit read in each orientation go to
   * Android/data/<package>/files/scan-debug/<timestamp>/ (pulled with adb, never uploaded).
   */
  var debugRecord: Boolean = false
    set(value) {
      if (value && !field) startRecording()
      field = value
    }
  private var recordDir: File? = null
  private var recordIndex = 0

  private fun startRecording() {
    val root = context.getExternalFilesDir("scan-debug") ?: return
    recordDir = File(root, java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.US).format(java.util.Date()))
      .also { it.mkdirs() }
    recordIndex = 0
  }

  private fun saveJpeg(bmp: Bitmap, file: File, quality: Int) {
    FileOutputStream(file).use { bmp.compress(Bitmap.CompressFormat.JPEG, quality, it) }
  }

  /** Writes one frame record; runs on the analysis thread. */
  /** Upright copy of the whole frame (half size for blurry frames), for recording only. */
  private fun uprightFull(image: ImageProxy, half: Boolean): Bitmap? = try {
    val raw = image.toBitmap()
    val m = Matrix().apply {
      postRotate(image.imageInfo.rotationDegrees.toFloat())
      if (half) postScale(0.5f, 0.5f)
    }
    val full = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true)
    if (full !== raw) raw.recycle()
    full
  } catch (_: Exception) { null }

  /** Writes one frame record and recycles the bitmaps it was given. */
  private fun record(full: Bitmap?, crop: Bitmap?, sharp: Double, skipped: Boolean, readings: JSONArray?) {
    val dir = recordDir
    if (dir == null || recordIndex >= MAX_RECORD_FRAMES) { full?.recycle(); crop?.recycle(); return }
    val i = recordIndex++
    val name = String.format(java.util.Locale.US, "%04d", i)
    try {
      if (full != null) saveJpeg(full, File(dir, "${name}_full.jpg"), 88)
      if (crop != null) saveJpeg(crop, File(dir, "${name}_crop.jpg"), 92)
      val rect = viewRect()
      val meta = JSONObject()
        .put("index", i)
        .put("t_ms", System.currentTimeMillis())
        .put("sharpness", sharp)
        .put("skipped_blurry", skipped)
        .put("torch", torch)
        .put("view_w", width).put("view_h", height)
        .put("crop_rect_view_px", if (rect == null) JSONObject.NULL else JSONArray(rect.map { it.toDouble() }))
        .put("crop_w", crop?.width ?: 0).put("crop_h", crop?.height ?: 0)
        .put("readings", readings ?: JSONArray())
      File(dir, "frames.jsonl").appendText(meta.toString() + "\n")
    } catch (_: Exception) {
      // Recording is best effort and never blocks the scan.
    } finally {
      full?.recycle()
      crop?.recycle()
    }
  }

  var torch: Boolean = false
    set(value) {
      field = value
      camera?.cameraControl?.enableTorch(value)
    }

  // React Native does not lay out natively-added children: let Android measure/layout them
  // (PreviewView adds its own TextureView once the camera surface is requested).
  override val shouldUseAndroidLayout = true

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val w = MeasureSpec.getSize(widthMeasureSpec)
    val h = MeasureSpec.getSize(heightMeasureSpec)
    previewView.measure(
      MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY)
    )
    setMeasuredDimension(w, h)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    previewView.layout(0, 0, right - left, bottom - top)
  }

  fun setActive(value: Boolean) {
    if (value == active) return
    active = value
    if (active) bind() else unbind()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (active) bind()
  }

  override fun onDetachedFromWindow() {
    unbind()
    super.onDetachedFromWindow()
  }

  fun release() {
    unbind()
    recognizer.close()
    analysisExecutor.shutdown()
  }

  private fun bind() {
    val owner = appContext.currentActivity as? LifecycleOwner ?: run {
      onError(mapOf("message" to "no_lifecycle_owner"))
      return
    }
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      try {
        val p = future.get()
        provider = p
        // Same 16:9 resolution for preview and analysis, so the on-screen rectangle maps
        // exactly onto the analysed frame.
        val selector = ResolutionSelector.Builder()
          .setResolutionStrategy(
            ResolutionStrategy(Size(1920, 1080), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
          )
          .build()
        val prev = Preview.Builder().setResolutionSelector(selector).build()
          .also { it.surfaceProvider = previewView.surfaceProvider }
        val an = ImageAnalysis.Builder()
          .setResolutionSelector(selector)
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .build()
        an.setAnalyzer(analysisExecutor) { image -> analyze(image) }
        preview?.let { p.unbind(it) }
        analysis?.let { p.unbind(it) }
        val cam = p.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, prev, an)
        camera = cam
        cam.cameraControl.enableTorch(torch)
        lastFocusMs = 0L
        preview = prev
        analysis = an
      } catch (e: Exception) {
        onError(mapOf("message" to (e.message ?: e.toString())))
      }
    }, ContextCompat.getMainExecutor(context))
  }

  private fun unbind() {
    val p = provider ?: return
    ContextCompat.getMainExecutor(context).execute {
      preview?.let { p.unbind(it) }
      analysis?.let { it.clearAnalyzer(); p.unbind(it) }
      camera?.cameraControl?.enableTorch(false)
      preview = null
      analysis = null
      camera = null
    }
  }

  /** Variance of the Laplacian on a sub-sampled luma plane, normalised to ~[0, 1]. */
  private fun sharpness(image: ImageProxy): Double {
    val plane = image.planes[0]
    val buf = plane.buffer
    val rowStride = plane.rowStride
    val w = image.width
    val h = image.height
    val step = 4
    var sum = 0.0
    var sumSq = 0.0
    var n = 0
    // Central 60 % of the frame: the club head sits in the on-screen rectangle,
    // a plain background around it must not drag the score down.
    val x0 = maxOf(step, (w * 0.2).toInt()); val x1 = minOf(w - step, (w * 0.8).toInt())
    val y0 = maxOf(step, (h * 0.2).toInt()); val y1 = minOf(h - step, (h * 0.8).toInt())
    var y = y0
    while (y < y1) {
      var x = x0
      while (x < x1) {
        val c = buf.get(y * rowStride + x).toInt() and 0xFF
        val l = buf.get(y * rowStride + x - step).toInt() and 0xFF
        val r = buf.get(y * rowStride + x + step).toInt() and 0xFF
        val u = buf.get((y - step) * rowStride + x).toInt() and 0xFF
        val d = buf.get((y + step) * rowStride + x).toInt() and 0xFF
        val lap = (l + r + u + d - 4 * c).toDouble()
        sum += lap
        sumSq += lap * lap
        n++
        x += step
      }
      y += step
    }
    if (n == 0) return 0.0
    val mean = sum / n
    val variance = sumSq / n - mean * mean
    // ~300 is a crisp engraving close-up (step-4 sampling keeps it resolution-tolerant); clamp to [0, 1]
    return (variance / 300.0).coerceIn(0.0, 1.0)
  }

  @SuppressLint("UnsafeOptInUsageError")
  private fun analyze(image: ImageProxy) {
    val now = System.currentTimeMillis()
    val media = image.image
    if (!active || media == null || busy.get() || now - lastRunMs < minIntervalMs) {
      image.close()
      return
    }
    val sharp = try { sharpness(image) } catch (_: Exception) { 0.0 }
    if (sharp < minSharpness) {
      lastRunMs = now
      onText(mapOf("lines" to emptyList<String>(), "sharpness" to sharp, "skipped" to true))
      if (debugRecord) record(uprightFull(image, true), null, sharp, true, null)

      image.close()
      return
    }
    busy.set(true)
    lastRunMs = now
    if (now - lastFocusMs > FOCUS_EVERY_MS) {
      lastFocusMs = now
      post { focusOnScanRect() }
    }
    val crop = try { scanCrop(image) } catch (_: Exception) { null }
    val recording = debugRecord
    val fullForRecord = if (recording) uprightFull(image, false) else null
    // Vertical engravings ("245" along the back) are found by ML Kit's own layout analysis.
    val base = image.imageInfo.rotationDegrees
    val tasks = ROTATION_OFFSETS.map { offset ->
      if (crop != null) recognizer.process(InputImage.fromBitmap(crop, offset))
      else recognizer.process(InputImage.fromMediaImage(media, (base + offset) % 360))
    }
    Tasks.whenAllComplete(tasks).addOnCompleteListener {
      try {
        val ok = tasks.filter { it.isSuccessful }
        if (ok.isEmpty()) {
          val e = tasks.firstNotNullOfOrNull { it.exception }
          onError(mapOf("message" to (e?.message ?: "text_recognition_failed")))
        } else {
          val lines = LinkedHashSet<String>()
          ok.forEach { t -> t.result.textBlocks.forEach { b -> b.lines.forEach { lines.add(it.text) } } }
          onText(mapOf("lines" to lines.toList(), "sharpness" to sharp, "skipped" to false))
        }
        if (recording) { // value captured at frame start: owner of crop + full is decided once
          val readings = JSONArray()
          tasks.forEachIndexed { k, t ->
            val r = JSONObject().put("rotation_offset", ROTATION_OFFSETS[k])
            if (t.isSuccessful) {
              val ls = JSONArray()
              t.result.textBlocks.forEach { b ->
                b.lines.forEach { l ->
                  val bb = l.boundingBox
                  ls.put(
                    JSONObject().put("text", l.text).put("confidence", l.confidence.toDouble())
                      .put("box", if (bb == null) JSONObject.NULL else JSONArray(listOf(bb.left, bb.top, bb.right, bb.bottom)))
                  )
                }
              }
              r.put("lines", ls)
            } else r.put("error", t.exception?.message ?: "failed")
            readings.put(r)
          }
          analysisExecutor.execute { record(fullForRecord, crop, sharp, false, readings) }
        }
      } finally {
        busy.set(false)
        image.close()
        if (!recording) crop?.recycle()
      }
    }
  }

  /** Scan rectangle (+ margin) in view pixels. */
  private fun viewRect(): FloatArray? {
    val vw = width.toFloat()
    val vh = height.toFloat()
    if (vw <= 0f || vh <= 0f || cropRect.size != 4) return null
    val l = (cropRect[0] - CROP_MARGIN).coerceIn(0.0, 1.0) * vw
    val t = (cropRect[1] - CROP_MARGIN).coerceIn(0.0, 1.0) * vh
    val r = (cropRect[2] + CROP_MARGIN).coerceIn(0.0, 1.0) * vw
    val b = (cropRect[3] + CROP_MARGIN).coerceIn(0.0, 1.0) * vh
    if (r - l < 8f || b - t < 8f) return null
    return floatArrayOf(l.toFloat(), t.toFloat(), r.toFloat(), b.toFloat())
  }

  /**
   * Upright crop of the scan rectangle, mapped through the preview's FILL_CENTER scaling, and
   * upscaled so its long side reaches ~1600 px (engraved characters ≥ ~20 px for ML Kit).
   */
  private fun scanCrop(image: ImageProxy): Bitmap? {
    val rect = viewRect() ?: return null
    val raw = image.toBitmap()
    val rot = image.imageInfo.rotationDegrees
    val upright = if (rot == 0) raw else {
      val m = Matrix().apply { postRotate(rot.toFloat()) }
      Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true).also { raw.recycle() }
    }
    val bw = upright.width.toFloat()
    val bh = upright.height.toFloat()
    val s = maxOf(width / bw, height / bh)
    val ox = (width - bw * s) / 2f
    val oy = (height - bh * s) / 2f
    val x0 = ((rect[0] - ox) / s).toInt().coerceIn(0, upright.width - 1)
    val y0 = ((rect[1] - oy) / s).toInt().coerceIn(0, upright.height - 1)
    val x1 = ((rect[2] - ox) / s).toInt().coerceIn(x0 + 1, upright.width)
    val y1 = ((rect[3] - oy) / s).toInt().coerceIn(y0 + 1, upright.height)
    val cw = x1 - x0
    val ch = y1 - y0
    val up = (TARGET_LONG_SIDE / maxOf(cw, ch).toFloat()).coerceIn(1f, MAX_UPSCALE)
    val m = Matrix().apply { postScale(up, up) }
    val out = Bitmap.createBitmap(upright, x0, y0, cw, ch, m, true)
    if (out !== upright) upright.recycle()
    return out
  }

  /** Pins autofocus / exposure on the scan rectangle (close-up engravings). */
  private fun focusOnScanRect() {
    val cam = camera ?: return
    val rect = viewRect() ?: return
    try {
      val factory = previewView.meteringPointFactory
      val point = factory.createPoint((rect[0] + rect[2]) / 2f, (rect[1] + rect[3]) / 2f, 0.3f)
      val action = FocusMeteringAction.Builder(point, FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE)
        .setAutoCancelDuration(FOCUS_EVERY_MS, java.util.concurrent.TimeUnit.MILLISECONDS)
        .build()
      cam.cameraControl.startFocusAndMetering(action)
    } catch (_: Exception) {
      // Focus is best effort: the continuous autofocus stays on.
    }
  }
}

// One reading per frame: ML Kit already finds vertical / sideways text by itself (replay bench
// 2026-12-01: 0°, +90° and −90° readings of the same frame were identical, at 3× the cost).
private val ROTATION_OFFSETS = intArrayOf(0)
private const val CROP_MARGIN = 0.06
private const val TARGET_LONG_SIDE = 1600f
private const val MAX_UPSCALE = 2.5f
private const val FOCUS_EVERY_MS = 2500L
private const val MAX_RECORD_FRAMES = 400
