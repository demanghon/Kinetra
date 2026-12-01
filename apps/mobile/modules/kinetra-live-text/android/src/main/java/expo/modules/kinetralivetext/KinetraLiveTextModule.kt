package expo.modules.kinetralivetext

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class KinetraLiveTextModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KinetraLiveText")

    // Dev-only OCR replay bench driven by adb broadcast (no-op in non-debuggable builds).
    OnCreate {
      appContext.reactContext?.let { ScanReplay.register(it.applicationContext) }
    }

    // One-shot OCR of a still photo (launch monitor screen, REQ-SIM-006): bundled ML Kit Latin
    // recognizer, 100 % on-device. Returns every line with its bounding box and confidence.
    AsyncFunction("recognizeImageAsync") { uri: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject(CodedException("ERR_NO_CONTEXT", "Contexte Android indisponible", null))
        return@AsyncFunction
      }
      val image = try {
        InputImage.fromFilePath(context, Uri.parse(uri))
      } catch (e: Exception) {
        promise.reject(CodedException("ERR_IMAGE", e.message ?: "Image illisible", e))
        return@AsyncFunction
      }
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      recognizer.process(image)
        .addOnSuccessListener { text ->
          val lines = text.textBlocks.flatMap { block ->
            block.lines.map { line ->
              val box = line.boundingBox
              mapOf(
                "text" to line.text,
                "left" to (box?.left ?: 0),
                "top" to (box?.top ?: 0),
                "right" to (box?.right ?: 0),
                "bottom" to (box?.bottom ?: 0),
                "confidence" to line.confidence.toDouble()
              )
            }
          }
          promise.resolve(mapOf("width" to image.width, "height" to image.height, "lines" to lines))
          recognizer.close()
        }
        .addOnFailureListener { e ->
          promise.reject(CodedException("ERR_OCR", e.message ?: "OCR impossible", e))
          recognizer.close()
        }
    }

    View(KinetraLiveTextView::class) {
      Events("onText", "onError")

      Prop("active") { view: KinetraLiveTextView, active: Boolean ->
        view.setActive(active)
      }
      Prop("minIntervalMs") { view: KinetraLiveTextView, ms: Int ->
        view.minIntervalMs = ms.toLong().coerceAtLeast(100L)
      }
      Prop("minSharpness") { view: KinetraLiveTextView, v: Double ->
        view.minSharpness = v
      }
      Prop("cropRect") { view: KinetraLiveTextView, v: List<Double> ->
        view.cropRect = v
      }
      Prop("torch") { view: KinetraLiveTextView, v: Boolean ->
        view.torch = v
      }
      Prop("debugRecord") { view: KinetraLiveTextView, v: Boolean ->
        view.debugRecord = v
      }

      OnViewDestroys { view: KinetraLiveTextView ->
        view.release()
      }
    }
  }
}
