package expo.modules.kinetracamera

import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Swing camera (ticket 23): CameraX preview + video capture at the chosen resolution and frame
 * rate (regular up to 60 fps, constrained high-speed for 120 / 240 fps), the modes the selected
 * camera really offers, the auto-exposure values (light) and the measured frame rate of each clip.
 */
class KinetraCameraModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KinetraCamera")

    View(KinetraCameraView::class) {
      Events("onCameraReady", "onModes", "onLight", "onCameraError")

      Prop("facing") { view: KinetraCameraView, v: String? -> view.facing = v ?: "back" }
      Prop("zoom") { view: KinetraCameraView, v: Float? -> view.zoom = v ?: 1f }
      Prop("fps") { view: KinetraCameraView, v: Int? -> view.fps = v ?: 0 }
      Prop("quality") { view: KinetraCameraView, v: String? -> view.quality = v ?: "FHD" }
      Prop("highSpeed") { view: KinetraCameraView, v: Boolean? -> view.highSpeed = v ?: false }
      Prop("torch") { view: KinetraCameraView, v: Boolean? -> view.torch = v ?: false }
      Prop("mute") { view: KinetraCameraView, v: Boolean? -> view.mute = v ?: false }
      Prop("active") { view: KinetraCameraView, v: Boolean? -> view.active = v ?: true }

      OnViewDidUpdateProps { view: KinetraCameraView -> view.applyProps() }
      OnViewDestroys { view: KinetraCameraView -> view.release() }

      AsyncFunction("startRecording") { view: KinetraCameraView, maxDurationS: Double, promise: Promise ->
        view.startRecording(maxDurationS, promise)
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("stopRecording") { view: KinetraCameraView ->
        view.stopRecording()
      }.runOnQueue(Queues.MAIN)
    }
  }
}
