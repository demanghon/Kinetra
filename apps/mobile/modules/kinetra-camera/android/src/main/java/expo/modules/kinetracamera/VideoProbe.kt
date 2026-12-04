package expo.modules.kinetracamera

import android.media.MediaExtractor
import android.media.MediaFormat
import java.io.File

/** What a recorded clip really contains: frame rate from the frame timestamps, size, audio. */
data class ProbeResult(val fps: Double, val width: Int, val height: Int, val durationS: Double, val hasAudio: Boolean)

object VideoProbe {
  fun probe(file: File): ProbeResult {
    val ex = MediaExtractor()
    try {
      ex.setDataSource(file.absolutePath)
      var video = -1
      var hasAudio = false
      var width = 0
      var height = 0
      for (i in 0 until ex.trackCount) {
        val f = ex.getTrackFormat(i)
        val mime = f.getString(MediaFormat.KEY_MIME) ?: ""
        if (mime.startsWith("video/") && video < 0) {
          video = i
          width = f.getInteger(MediaFormat.KEY_WIDTH)
          height = f.getInteger(MediaFormat.KEY_HEIGHT)
          val rot = if (f.containsKey(MediaFormat.KEY_ROTATION)) f.getInteger(MediaFormat.KEY_ROTATION) else 0
          if (rot == 90 || rot == 270) { val t = width; width = height; height = t }
        } else if (mime.startsWith("audio/")) {
          hasAudio = true
        }
      }
      if (video < 0) return ProbeResult(0.0, 0, 0, 0.0, hasAudio)
      ex.selectTrack(video)
      var n = 0
      var first = Long.MAX_VALUE
      var last = Long.MIN_VALUE
      while (ex.sampleTime >= 0) {
        val t = ex.sampleTime
        if (t < first) first = t
        if (t > last) last = t
        n++
        ex.advance()
      }
      val span = (last - first).toDouble()
      val fps = if (n > 1 && span > 0) (n - 1) * 1e6 / span else 0.0
      return ProbeResult(fps, width, height, if (n > 0) span / 1e6 else 0.0, hasAudio)
    } finally {
      ex.release()
    }
  }
}
