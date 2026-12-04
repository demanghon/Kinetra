package expo.modules.kinetrapose

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageFormat
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import java.math.BigDecimal
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import java.math.RoundingMode
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Pose track of a swing clip, on the phone (ticket 20): every frame is decoded in order with
 * MediaCodec, converted to RGB (display rotation applied, long side ≤ [MAX_SIDE]) and fed to the
 * bundled MediaPipe Pose Landmarker Full in VIDEO mode, with the companion's thresholds.
 *
 * Output JSON = `extract_pose_track` in src/video-sync/benchmark/analyze_swing_mediapipe.py:
 * {version, source, model, fps, width, height, total_frames, frames:[{i, lm[66], az}],
 *  audio_rms_10ms, benchmark}. The swing analysis itself runs in TypeScript (swing-analysis.ts).
 */
class PoseTrackExtractor(private val context: Context) {
  companion object {
    private const val TAG = "KinetraPose"
    const val MODEL_ASSET = "pose_landmarker_full.task"
    const val MODEL_NAME = "pose_landmarker_full.task (FP16 mobile)"
    /** MediaPipe crops the golfer and resizes to 256 px: a longer side than this only costs time. */
    const val MAX_SIDE = 960
    const val POSE_FPS = 30.0
    private const val SLOTS = 3
    private const val TIMEOUT_US = 10_000L
  }

  class Cancelled : RuntimeException("Analyse annulée")

  @Volatile var cancelled = false

  private fun createLandmarker(useGpu: Boolean): PoseLandmarker {
    val base = BaseOptions.builder()
      .setModelAssetPath(MODEL_ASSET)
      .setDelegate(if (useGpu) Delegate.GPU else Delegate.CPU)
      .build()
    val options = PoseLandmarker.PoseLandmarkerOptions.builder()
      .setBaseOptions(base)
      .setRunningMode(RunningMode.VIDEO)
      .setNumPoses(1)
      .setMinPoseDetectionConfidence(0.45f)
      .setMinPosePresenceConfidence(0.45f)
      .setMinTrackingConfidence(0.45f)
      .build()
    return PoseLandmarker.createFromOptions(context, options)
  }

  /** Python `round(x, 2)` on the exact double. */
  private fun r2(x: Double): Double = BigDecimal(x).setScale(2, RoundingMode.HALF_EVEN).toDouble()

  fun extract(uri: String, preferGpu: Boolean, onProgress: (Int, Int) -> Unit): String {
    val t0 = SystemClock.elapsedRealtime()
    val extractor = MediaExtractor()
    extractor.setDataSource(context, Uri.parse(uri), null)
    var videoTrack = -1
    for (k in 0 until extractor.trackCount) {
      val mime = extractor.getTrackFormat(k).getString(MediaFormat.KEY_MIME) ?: continue
      if (mime.startsWith("video/")) { videoTrack = k; break }
    }
    if (videoTrack < 0) { extractor.release(); throw IllegalArgumentException("Aucune piste vidéo") }
    extractor.selectTrack(videoTrack)
    val format = extractor.getTrackFormat(videoTrack)
    val mime = format.getString(MediaFormat.KEY_MIME)!!
    val rotation = if (format.containsKey(MediaFormat.KEY_ROTATION)) format.getInteger(MediaFormat.KEY_ROTATION) else 0
    val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L

    // First pass on the sample table: frame count (cv2 CAP_PROP_FRAME_COUNT) and mean fps.
    // fps comes from the real sample timestamps, not the header duration: a truncated file
    // (header says 22.9 s, samples stop at 14.0 s) otherwise gives a wrong fps and wrong times.
    var sampleCount = 0
    var firstUs = Long.MAX_VALUE
    var lastUs = Long.MIN_VALUE
    while (extractor.sampleTime >= 0) {
      val ts = extractor.sampleTime
      if (ts < firstUs) firstUs = ts
      if (ts > lastUs) lastUs = ts
      sampleCount++
      extractor.advance()
    }
    extractor.seekTo(0, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
    val fps = when {
      sampleCount > 1 && lastUs > firstUs -> (sampleCount - 1) * 1_000_000.0 / (lastUs - firstUs)
      durationUs > 0 && sampleCount > 1 -> sampleCount * 1_000_000.0 / durationUs
      format.containsKey(MediaFormat.KEY_FRAME_RATE) -> format.getInteger(MediaFormat.KEY_FRAME_RATE).toDouble()
      else -> 30.0
    }
    // REQ-SYNC-010: the pose pass runs at ~30 fps. Every frame is decoded, but only one in
    // `stride` is converted and fed to MediaPipe (60 fps → 2, 120 → 4, 240 → 8; 30 fps → 1, like
    // the companion). The track then describes a `poseFps` clip, so the analysis is unchanged.
    val stride = max(1, (fps / POSE_FPS).roundToInt())
    val poseFps = fps / stride
    val poseCount = (sampleCount + stride - 1) / stride

    format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
    val codec = MediaCodec.createDecoderByType(mime)
    codec.configure(format, null, null, 0)
    codec.start()

    var delegate = if (preferGpu) "GPU" else "CPU"
    var landmarker = try { createLandmarker(preferGpu) } catch (e: Exception) {
      Log.w(TAG, "GPU delegate unavailable, CPU fallback", e)
      delegate = "CPU"
      createLandmarker(false)
    }
    val tModel = SystemClock.elapsedRealtime()

    val frames = StringBuilder()
    var detected = 0
    var frameIdx = 0
    val inferMs = ArrayList<Double>()

    // Decode + convert on a producer thread while MediaPipe runs on this one (pipelined):
    // SLOTS bitmaps circulate between `free` and `ready`. Producer-owned state (decodedIdx,
    // convertMs, outW, outH) is read only after join().
    class Slot(val bitmap: Bitmap, val pixels: IntArray)
    class Ready(val slot: Slot?, val index: Int) // slot == null: end of stream
    val free = ArrayBlockingQueue<Slot>(SLOTS)
    val ready = ArrayBlockingQueue<Ready>(SLOTS + 1)
    val failure = AtomicReference<Throwable?>(null)
    val stop = AtomicBoolean(false)
    var decodedIdx = 0
    var convertMs = 0.0
    var outW = 0
    var outH = 0

    val producer = Thread({
      try {
        val info = MediaCodec.BufferInfo()
        var inputDone = false
        var outputDone = false
        var poseIdx = 0
        while (!outputDone && !stop.get() && !cancelled) {
          if (!inputDone) {
            val inIdx = codec.dequeueInputBuffer(TIMEOUT_US)
            if (inIdx >= 0) {
              val buf = codec.getInputBuffer(inIdx)!!
              val size = extractor.readSampleData(buf, 0)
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
          if (outIdx < 0) continue
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
          val keep = info.size > 0 && decodedIdx++ % stride == 0
          val image = if (keep) codec.getOutputImage(outIdx) else null
          if (image != null) {
            val tc = SystemClock.elapsedRealtimeNanos()
            if (outW == 0) {
              val crop = image.cropRect
              val step = max(1, ceil(max(crop.width(), crop.height()).toDouble() / MAX_SIDE).toInt())
              val w = crop.width() / step
              val h = crop.height() / step
              val swap = rotation == 90 || rotation == 270
              outW = if (swap) h else w
              outH = if (swap) w else h
              repeat(SLOTS) { free.put(Slot(Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888), IntArray(outW * outH))) }
            }
            val slot = free.take()
            yuvToArgb(image, slot.pixels, outW, outH, rotation)
            image.close()
            slot.bitmap.setPixels(slot.pixels, 0, outW, 0, 0, outW, outH)
            convertMs += (SystemClock.elapsedRealtimeNanos() - tc) / 1e6
            ready.put(Ready(slot, poseIdx++))
          }
          codec.releaseOutputBuffer(outIdx, false)
        }
      } catch (_: InterruptedException) {
      } catch (e: Throwable) {
        failure.set(e)
      } finally {
        ready.offer(Ready(null, -1)) // at most SLOTS items are queued: always room
      }
    }, "kinetra-pose-decode")

    producer.start()
    try {
      while (true) {
        if (cancelled) throw Cancelled()
        val r = ready.take()
        val slot = r.slot ?: break
        frameIdx = r.index
        val tsMs = ((frameIdx / poseFps) * 1000.0).roundToInt().toLong()
        val mpImage = BitmapImageBuilder(slot.bitmap).build()
        val ti = SystemClock.elapsedRealtimeNanos()
        val result = landmarker.detectForVideo(mpImage, tsMs)
        inferMs.add((SystemClock.elapsedRealtimeNanos() - ti) / 1e6)
        free.put(slot)

        val poses = result.landmarks()
        if (poses.isNotEmpty()) {
          val lm = poses[0]
          if (detected > 0) frames.append(',')
          frames.append("{\"i\":").append(frameIdx).append(",\"lm\":[")
          for (k in 0 until 33) {
            if (k > 0) frames.append(',')
            frames.append(r2(lm[k].x().toDouble() * 100.0)).append(',').append(r2(lm[k].y().toDouble() * 100.0))
          }
          frames.append("],\"az\":")
          val world = result.worldLandmarks()
          if (world.isNotEmpty()) {
            val wl = world[0]
            val dx = abs(wl[12].x().toDouble() - wl[11].x().toDouble())
            val dz = abs(wl[12].z().toDouble() - wl[11].z().toDouble())
            frames.append(Math.toDegrees(atan2(dz, dx + 1e-6)))
          } else {
            frames.append("null")
          }
          frames.append('}')
          detected++
        }
        frameIdx++
        if (frameIdx % 10 == 0) onProgress(frameIdx, poseCount)
      }
      failure.get()?.let { throw it }
      if (cancelled) throw Cancelled()
    } finally {
      stop.set(true)
      producer.interrupt()
      producer.join()
      codec.stop()
      codec.release()
      extractor.release()
      landmarker.close()
    }
    onProgress(frameIdx, poseCount)
    val tPose = SystemClock.elapsedRealtime()

    val audio = try { AudioEnvelope.rms10ms(context, uri) } catch (e: Exception) {
      Log.w(TAG, "audio envelope failed", e); null
    }
    val tEnd = SystemClock.elapsedRealtime()

    val sorted = inferMs.sorted()
    val mean = if (inferMs.isEmpty()) 0.0 else inferMs.average()
    val p95 = if (sorted.isEmpty()) 0.0 else percentile(sorted, 95.0)
    val sb = StringBuilder(frames.length + 4096)
    sb.append("{\"version\":1,\"source\":").append(jsonString(Uri.parse(uri).lastPathSegment ?: "clip"))
      .append(",\"model\":").append(jsonString(MODEL_NAME))
      .append(",\"fps\":").append(poseFps)
      .append(",\"width\":").append(outW)
      .append(",\"height\":").append(outH)
      .append(",\"total_frames\":").append(poseCount)
      .append(",\"frames\":[").append(frames).append(']')
      .append(",\"audio_rms_10ms\":")
    if (audio == null) sb.append("null") else {
      sb.append('[')
      audio.forEachIndexed { k, v -> if (k > 0) sb.append(','); sb.append(v.toDouble()) }
      sb.append(']')
    }
    sb.append(",\"benchmark\":{")
      .append("\"device\":true,\"delegate\":").append(jsonString(delegate))
      .append(",\"decoded_frames\":").append(decodedIdx)
      .append(",\"pose_frames\":").append(frameIdx)
      .append(",\"source_fps\":").append(fps)
      .append(",\"header_duration_s\":").append(durationUs / 1e6)
      .append(",\"samples_end_s\":").append(if (lastUs > firstUs) (lastUs - firstUs) / 1e6 else 0.0)
      .append(",\"pose_stride\":").append(stride)
      .append(",\"mean_inference_ms\":").append(round1(mean))
      .append(",\"p95_inference_ms\":").append(round1(p95))
      .append(",\"total_pass_s\":").append(round2(inferMs.sum() / 1000.0))
      .append(",\"convert_s\":").append(round2(convertMs / 1000.0))
      .append(",\"model_load_s\":").append(round2((tModel - t0) / 1000.0))
      .append(",\"pose_wall_s\":").append(round2((tPose - t0) / 1000.0))
      .append(",\"audio_s\":").append(round2((tEnd - tPose) / 1000.0))
      .append(",\"wall_s\":").append(round2((tEnd - t0) / 1000.0))
      .append("}}")
    return sb.toString()
  }

  private fun percentile(sorted: List<Double>, q: Double): Double {
    val pos = (sorted.size - 1) * q / 100.0
    val lo = pos.toInt()
    val hi = min(sorted.size - 1, lo + 1)
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
  }

  private fun round1(x: Double) = (x * 10).roundToInt() / 10.0
  private fun round2(x: Double) = (x * 100).roundToInt() / 100.0

  private fun jsonString(s: String): String =
    "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ") + "\""

  /**
   * YUV_420_888 (or 10-bit P010) → ARGB, nearest-neighbour downscale and display rotation in one
   * pass. BT.601 limited range, like OpenCV/ffmpeg default conversion on the companion.
   */
  /**
   * Nearest-neighbour YUV → ARGB (BT.601 limited range) with downscale and display rotation.
   * Planes are bulk-copied once per frame and every index is precomputed once per clip
   * ([YuvTables]): per-pixel ByteBuffer.get was 200–400 ms per frame on the Pixel.
   */
  private class YuvTables(
    val key: Long,
    val yCol: IntArray, val uCol: IntArray, val vCol: IntArray,
    val yRowOff: IntArray, val uRowOff: IntArray, val vRowOff: IntArray,
    val dst: IntArray,
  )

  private var tables: YuvTables? = null
  private var yArr = ByteArray(0)
  private var uArr = ByteArray(0)
  private var vArr = ByteArray(0)

  private fun copyPlane(buf: java.nio.ByteBuffer, arr: ByteArray): ByteArray {
    val n = buf.remaining()
    val a = if (arr.size >= n) arr else ByteArray(n)
    buf.duplicate().get(a, 0, n)
    return a
  }

  private fun yuvToArgb(image: Image, out: IntArray, outW: Int, outH: Int, rotation: Int) {
    val crop = image.cropRect
    val planes = image.planes
    val hi = if (image.format == ImageFormat.YCBCR_P010) 1 else 0 // P010: high byte of each 16-bit sample
    val swap = rotation == 90 || rotation == 270
    val w = if (swap) outH else outW // unrotated sampled size
    val h = if (swap) outW else outH
    val key = (planes[0].rowStride.toLong() shl 48) xor (planes[1].rowStride.toLong() shl 32) xor
      (planes[1].pixelStride.toLong() shl 24) xor (crop.left.toLong() shl 12) xor crop.top.toLong() xor
      (w.toLong() shl 40) xor (rotation.toLong() shl 56)
    val t = tables?.takeIf { it.key == key } ?: run {
      val stepX = crop.width().toDouble() / w
      val stepY = crop.height().toDouble() / h
      val yCol = IntArray(w); val uCol = IntArray(w); val vCol = IntArray(w)
      for (sx in 0 until w) {
        val px = crop.left + (sx * stepX).toInt()
        yCol[sx] = px * planes[0].pixelStride + hi
        uCol[sx] = (px / 2) * planes[1].pixelStride + hi
        vCol[sx] = (px / 2) * planes[2].pixelStride + hi
      }
      val yRowOff = IntArray(h); val uRowOff = IntArray(h); val vRowOff = IntArray(h)
      for (sy in 0 until h) {
        val py = crop.top + (sy * stepY).toInt()
        yRowOff[sy] = py * planes[0].rowStride
        uRowOff[sy] = (py / 2) * planes[1].rowStride
        vRowOff[sy] = (py / 2) * planes[2].rowStride
      }
      val dst = IntArray(w * h)
      for (sy in 0 until h) for (sx in 0 until w) {
        val ox: Int
        val oy: Int
        when (rotation) {
          90 -> { ox = h - 1 - sy; oy = sx }
          180 -> { ox = w - 1 - sx; oy = h - 1 - sy }
          270 -> { ox = sy; oy = w - 1 - sx }
          else -> { ox = sx; oy = sy }
        }
        dst[sy * w + sx] = oy * outW + ox
      }
      YuvTables(key, yCol, uCol, vCol, yRowOff, uRowOff, vRowOff, dst).also { tables = it }
    }

    yArr = copyPlane(planes[0].buffer, yArr)
    uArr = copyPlane(planes[1].buffer, uArr)
    vArr = copyPlane(planes[2].buffer, vArr)
    val ya = yArr; val ua = uArr; val va = vArr
    val yCol = t.yCol; val uCol = t.uCol; val vCol = t.vCol; val dst = t.dst
    var i = 0
    for (sy in 0 until h) {
      val yr = t.yRowOff[sy]; val ur = t.uRowOff[sy]; val vr = t.vRowOff[sy]
      for (sx in 0 until w) {
        val y = ya[yr + yCol[sx]].toInt() and 0xFF
        val u = (ua[ur + uCol[sx]].toInt() and 0xFF) - 128
        val v = (va[vr + vCol[sx]].toInt() and 0xFF) - 128
        val c = 1.164f * (y - 16)
        var r = (c + 1.596f * v).toInt(); if (r < 0) r = 0 else if (r > 255) r = 255
        var g = (c - 0.392f * u - 0.813f * v).toInt(); if (g < 0) g = 0 else if (g > 255) g = 255
        var b = (c + 2.017f * u).toInt(); if (b < 0) b = 0 else if (b > 255) b = 255
        out[dst[i++]] = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
      }
    }
  }
}
