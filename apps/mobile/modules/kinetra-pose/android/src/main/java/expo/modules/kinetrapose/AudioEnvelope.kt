package expo.modules.kinetrapose

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Silent impact sensor (REQ-SYNC-003, ADR-0006): the clip's audio track decoded with MediaCodec,
 * mixed to mono, band-limited 2.5–12 kHz (two RBJ Butterworth biquads, as ffmpeg
 * `highpass=f=2500,lowpass=f=12000`) and reduced to a 10 ms RMS envelope. The peak / SNR
 * decision is made in TypeScript (`audioImpactS`), like the companion.
 */
object AudioEnvelope {
  private const val TIMEOUT_US = 10_000L

  private class Biquad(private val b0: Double, private val b1: Double, private val b2: Double, private val a1: Double, private val a2: Double) {
    private var x1 = 0.0; private var x2 = 0.0; private var y1 = 0.0; private var y2 = 0.0
    fun step(x: Double): Double {
      val y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
      x2 = x1; x1 = x; y2 = y1; y1 = y
      return y
    }
    companion object {
      private const val Q = 0.707
      fun highpass(f: Double, fs: Double): Biquad {
        val w = 2 * PI * f / fs; val alpha = sin(w) / (2 * Q); val c = cos(w); val a0 = 1 + alpha
        return Biquad((1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, -2 * c / a0, (1 - alpha) / a0)
      }
      fun lowpass(f: Double, fs: Double): Biquad {
        val w = 2 * PI * f / fs; val alpha = sin(w) / (2 * Q); val c = cos(w); val a0 = 1 + alpha
        return Biquad((1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, -2 * c / a0, (1 - alpha) / a0)
      }
    }
  }

  /** 10 ms RMS bins, or null when the clip has no (decodable) audio track. */
  fun rms10ms(context: Context, uri: String): FloatArray? {
    val extractor = MediaExtractor()
    extractor.setDataSource(context, Uri.parse(uri), null)
    var track = -1
    for (k in 0 until extractor.trackCount) {
      val mime = extractor.getTrackFormat(k).getString(MediaFormat.KEY_MIME) ?: continue
      if (mime.startsWith("audio/")) { track = k; break }
    }
    if (track < 0) { extractor.release(); return null }
    extractor.selectTrack(track)
    val format = extractor.getTrackFormat(track)
    val codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
    codec.configure(format, null, null, 0)
    codec.start()

    var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
    var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    var floatPcm = false
    var hp = Biquad.highpass(2500.0, rate.toDouble())
    var lp = Biquad.lowpass(minOf(12000.0, rate * 0.45), rate.toDouble())
    var win = rate / 100
    val bins = ArrayList<Float>()
    var acc = 0.0
    var count = 0
    val info = MediaCodec.BufferInfo()
    var inputDone = false
    var outputDone = false
    try {
      while (!outputDone) {
        if (!inputDone) {
          val inIdx = codec.dequeueInputBuffer(TIMEOUT_US)
          if (inIdx >= 0) {
            val size = extractor.readSampleData(codec.getInputBuffer(inIdx)!!, 0)
            if (size < 0) {
              codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              codec.queueInputBuffer(inIdx, 0, size, extractor.sampleTime, 0)
              extractor.advance()
            }
          }
        }
        val outIdx = codec.dequeueOutputBuffer(info, TIMEOUT_US)
        if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val of = codec.outputFormat
          rate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          channels = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          floatPcm = of.containsKey(MediaFormat.KEY_PCM_ENCODING) &&
            of.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
          hp = Biquad.highpass(2500.0, rate.toDouble())
          lp = Biquad.lowpass(minOf(12000.0, rate * 0.45), rate.toDouble())
          win = rate / 100
          continue
        }
        if (outIdx < 0) continue
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
        val buf = codec.getOutputBuffer(outIdx)!!.order(ByteOrder.nativeOrder())
        buf.position(info.offset)
        buf.limit(info.offset + info.size)
        if (floatPcm) {
          val fb = buf.asFloatBuffer()
          while (fb.remaining() >= channels) {
            var s = 0.0
            for (c in 0 until channels) s += fb.get()
            val y = lp.step(hp.step(s / channels))
            acc += y * y; count++
            if (count == win) { bins.add(sqrt(acc / win).toFloat()); acc = 0.0; count = 0 }
          }
        } else {
          val sb = buf.asShortBuffer()
          while (sb.remaining() >= channels) {
            var s = 0.0
            for (c in 0 until channels) s += sb.get() / 32768.0
            val y = lp.step(hp.step(s / channels))
            acc += y * y; count++
            if (count == win) { bins.add(sqrt(acc / win).toFloat()); acc = 0.0; count = 0 }
          }
        }
        codec.releaseOutputBuffer(outIdx, false)
      }
    } finally {
      codec.stop()
      codec.release()
      extractor.release()
    }
    return if (bins.isEmpty()) null else bins.toFloatArray()
  }
}
