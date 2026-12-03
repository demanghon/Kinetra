package expo.modules.kinetrapose

import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors

class KinetraPoseModule : Module() {
  // One analysis at a time, off the JS thread and off the module queue.
  private val executor = Executors.newSingleThreadExecutor()
  @Volatile private var current: PoseTrackExtractor? = null

  override fun definition() = ModuleDefinition {
    Name("KinetraPose")
    Events("onProgress")

    /**
     * Pose track of a local clip (file:// or content://) as a JSON string (see PoseTrackExtractor).
     * Emits onProgress {id, done, total} while decoding. Never touches the network.
     */
    AsyncFunction("extractPoseTrackAsync") { uri: String, id: String, preferGpu: Boolean, promise: Promise ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) {
        promise.reject(CodedException("ERR_NO_CONTEXT", "Contexte Android indisponible", null))
        return@AsyncFunction
      }
      executor.execute {
        val extractor = PoseTrackExtractor(context)
        current = extractor
        try {
          val json = extractor.extract(uri, preferGpu) { done, total ->
            sendEvent("onProgress", mapOf("id" to id, "done" to done, "total" to total))
          }
          promise.resolve(json)
        } catch (e: PoseTrackExtractor.Cancelled) {
          promise.reject(CodedException("ERR_CANCELLED", "Analyse annulée", e))
        } catch (e: Throwable) {
          promise.reject(CodedException("ERR_POSE", e.message ?: "Analyse vidéo impossible", e))
        } finally {
          current = null
        }
      }
    }

    Function("cancel") {
      current?.cancelled = true
    }

    OnDestroy {
      current?.cancelled = true
      executor.shutdown()
    }
  }
}
