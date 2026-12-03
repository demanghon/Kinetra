package expo.modules.kinetrapose

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.util.Log
import java.io.File
import java.util.concurrent.Executors

/**
 * Dev-only pose replay bench (debuggable builds only): runs the on-device pose extraction on a
 * clip pushed to the app's external files, so device and companion MediaPipe can be compared
 * from the PC (ticket 20) without touching the phone screen:
 *
 *   adb push clip.mov /sdcard/Android/data/com.kinetra.app/files/pose-replay/
 *   adb shell am broadcast -a com.kinetra.POSE_REPLAY -p com.kinetra.app --es file clip.mov [--ez gpu false]
 *   → pose-replay/clip.mov.track.json (+ logcat tag KinetraPoseReplay)
 */
class PoseReplayReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if ((context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) == 0) return
    // Keep the broadcast pending until the clip is done: otherwise the cached-apps freezer
    // freezes the (background) process ~10 s later, mid-extraction. Background budget: 60 s.
    val pending = goAsync()
    PoseReplay.handle(context.applicationContext, intent) { pending.finish() }
  }
}

object PoseReplay {
  private const val TAG = "KinetraPoseReplay"
  private val executor = Executors.newSingleThreadExecutor()

  fun handle(context: Context, intent: Intent, done: () -> Unit = {}) {
    val name = intent.getStringExtra("file") ?: return done()
    val gpu = intent.getBooleanExtra("gpu", true)
    val dir = File(context.getExternalFilesDir(null), "pose-replay")
    val clip = File(dir, name)
    executor.execute {
      try {
        Log.i(TAG, "start $name gpu=$gpu")
        val t0 = System.nanoTime()
        val json = PoseTrackExtractor(context).extract(Uri.fromFile(clip).toString(), gpu) { _, _ -> }
        File(dir, "$name.track.json").writeText(json)
        Log.i(TAG, "done $name -> $name.track.json in ${(System.nanoTime() - t0) / 1_000_000} ms")
      } catch (e: Throwable) {
        Log.e(TAG, "failed $name", e)
      } finally {
        done()
      }
    }
  }
}
