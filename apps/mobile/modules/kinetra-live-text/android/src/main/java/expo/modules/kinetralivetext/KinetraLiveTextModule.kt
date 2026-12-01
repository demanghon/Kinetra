package expo.modules.kinetralivetext

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class KinetraLiveTextModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KinetraLiveText")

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

      OnViewDestroys { view: KinetraLiveTextView ->
        view.release()
      }
    }
  }
}
