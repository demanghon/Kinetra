package expo.modules.kinetralivetext

import android.annotation.SuppressLint
import android.content.Context
import android.util.Size
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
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
  private var active = false
  private var lastRunMs = 0L

  var minIntervalMs: Long = 350L
  var minSharpness: Double = 0.0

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
        val prev = Preview.Builder().build().also { it.surfaceProvider = previewView.surfaceProvider }
        val selector = ResolutionSelector.Builder()
          .setResolutionStrategy(
            ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
          )
          .build()
        val an = ImageAnalysis.Builder()
          .setResolutionSelector(selector)
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .build()
        an.setAnalyzer(analysisExecutor) { image -> analyze(image) }
        preview?.let { p.unbind(it) }
        analysis?.let { p.unbind(it) }
        p.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, prev, an)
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
      preview = null
      analysis = null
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
    var y = step
    while (y < h - step) {
      var x = step
      while (x < w - step) {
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
    // ~300 is a crisp engraving close-up at 720p; clamp to [0, 1]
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
      image.close()
      return
    }
    busy.set(true)
    lastRunMs = now
    val input = InputImage.fromMediaImage(media, image.imageInfo.rotationDegrees)
    recognizer.process(input)
      .addOnSuccessListener { text ->
        val lines = text.textBlocks.flatMap { b -> b.lines.map { it.text } }
        onText(mapOf("lines" to lines, "sharpness" to sharp, "skipped" to false))
      }
      .addOnFailureListener { e -> onError(mapOf("message" to (e.message ?: e.toString()))) }
      .addOnCompleteListener {
        busy.set(false)
        image.close()
      }
  }
}
