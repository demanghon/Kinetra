package expo.modules.kinetralivetext

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Dev-only OCR replay bench (debuggable builds only, never in release): re-runs the bundled
 * ML Kit recognizer on frames recorded by the scan view, with configurable preprocessing, so
 * detection can be tuned from the PC without touching the phone screen:
 *
 *   adb shell am broadcast -n com.kinetra.app/expo.modules.kinetralivetext.ScanReplayReceiver \
 *     --es dir <recording dir name> --es variants '<json>' [--es files crop|full|both]
 *
 * variants: [{"name":"base","ops":[]},{"name":"ln","ops":[{"op":"gray"},{"op":"localnorm","r":15}]}]
 * ops: gray · stretch(lo,hi percentiles) · localnorm(r) · invert · unsharp(r,amount)
 *      · adaptive(r,c) · scale(f) · gamma(g) · crop(l,t,r,b fractions) · rotate(deg, pixels)
 * Results: scan-debug/<dir>/replay-<timestamp>.json (lines per file × variant × rotation).
 */
/** Declared only in the debug manifest; starts the app process in the background, no UI. */
class ScanReplayReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if ((context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) == 0) return
    ScanReplay.handle(context.applicationContext, intent)
  }
}

object ScanReplay {
  private const val ACTION = "com.kinetra.SCAN_REPLAY"
  private const val TAG = "KinetraScanReplay"
  private var registered = false
  private val executor = Executors.newSingleThreadExecutor()

  fun register(context: Context) {
    if (registered) return
    if ((context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) == 0) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context, intent: Intent) = handle(ctx.applicationContext, intent)
    }
    val filter = IntentFilter(ACTION)
    if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
    else context.registerReceiver(receiver, filter)
    registered = true
  }

  fun handle(context: Context, intent: Intent) {
    val dirName = intent.getStringExtra("dir") ?: return
    val variants = intent.getStringExtra("variants") ?: """[{"name":"base","ops":[]}]"""
    val files = intent.getStringExtra("files") ?: "crop"
    val rotations = intent.getStringExtra("rotations") ?: "0,90,270"
    executor.execute { run(context, dirName, variants, files, rotations) }
  }

  private fun run(context: Context, dirName: String, variantsJson: String, files: String, rotationsCsv: String) {
    val root = context.getExternalFilesDir("scan-debug") ?: return
    val dir = File(root, dirName)
    val stamp = System.currentTimeMillis()
    val status = File(dir, "replay-$stamp.status")
    try {
      status.writeText("running")
      val variants = JSONArray(variantsJson)
      val rotations = rotationsCsv.split(",").mapNotNull { it.trim().toIntOrNull() }
      val suffixes = when (files) { "full" -> listOf("_full.jpg"); "both" -> listOf("_crop.jpg", "_full.jpg"); else -> listOf("_crop.jpg") }
      val images = (dir.listFiles() ?: emptyArray())
        .filter { f -> suffixes.any { f.name.endsWith(it) } }
        .sortedBy { it.name }
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      val out = JSONArray()
      images.forEachIndexed { n, file ->
        Log.i(TAG, "image ${file.name}")
        val src = BitmapFactory.decodeFile(file.absolutePath) ?: return@forEachIndexed
        val perFile = JSONObject().put("file", file.name)
        val res = JSONArray()
        for (v in 0 until variants.length()) {
          val variant = variants.getJSONObject(v)
          val t0 = System.nanoTime()
          val img = applyOps(src, variant.optJSONArray("ops") ?: JSONArray())
          Log.i(TAG, "  variant ${variant.optString("name")} prepared ${img.width}x${img.height}")
          val prepMs = (System.nanoTime() - t0) / 1e6
          val readings = JSONArray()
          for (rot in rotations) {
            val t1 = System.nanoTime()
            val text = try { Tasks.await(recognizer.process(InputImage.fromBitmap(img, rot)), 20, java.util.concurrent.TimeUnit.SECONDS) } catch (e: Exception) { Log.w(TAG, "ocr failed: $e"); null }
            val lines = JSONArray()
            text?.textBlocks?.forEach { b -> b.lines.forEach { l -> lines.put(JSONObject().put("text", l.text).put("confidence", l.confidence.toDouble())) } }
            readings.put(JSONObject().put("rotation", rot).put("ms", (System.nanoTime() - t1) / 1e6).put("lines", lines))
          }
          res.put(JSONObject().put("variant", variant.optString("name")).put("prep_ms", prepMs).put("w", img.width).put("h", img.height).put("readings", readings))
          if (img !== src) img.recycle()
        }
        perFile.put("variants", res)
        out.put(perFile)
        src.recycle()
        status.writeText("running ${n + 1}/${images.size}")
        if (false) status.writeText("running ${n + 1}/${images.size}")
      }
      recognizer.close()
      File(dir, "replay-$stamp.json").writeText(out.toString())
      status.writeText("done ${images.size}")
      Log.i(TAG, "replay done: ${dir.name}/replay-$stamp.json (${images.size} images)")
    } catch (e: Exception) {
      status.writeText("error ${e.message}")
      Log.e(TAG, "replay failed", e)
    }
  }

  /* ───────────── preprocessing ops (plain Kotlin on luma, no extra dependency) ───────────── */

  private fun applyOps(src: Bitmap, ops: JSONArray): Bitmap {
    var bmp = src
    var luma: FloatArray? = null
    var w = src.width
    var h = src.height
    fun ensureLuma(): FloatArray {
      luma?.let { return it }
      val px = IntArray(w * h)
      bmp.getPixels(px, 0, w, 0, 0, w, h)
      val l = FloatArray(w * h) { i ->
        val c = px[i]
        0.299f * ((c shr 16) and 0xFF) + 0.587f * ((c shr 8) and 0xFF) + 0.114f * (c and 0xFF)
      }
      luma = l
      return l
    }
    for (k in 0 until ops.length()) {
      val op = ops.getJSONObject(k)
      when (op.getString("op")) {
        "rotate" -> {
          luma?.let { bmp = toBitmap(it, w, h, bmp, src); luma = null }
          val m = android.graphics.Matrix().apply { postRotate(op.optDouble("deg", 90.0).toFloat()) }
          val next = Bitmap.createBitmap(bmp, 0, 0, w, h, m, true)
          if (bmp !== src && next !== bmp) bmp.recycle()
          bmp = next; w = next.width; h = next.height
        }
        "scale", "crop" -> {
          // Geometry: materialise luma first if any, then resample the bitmap.
          luma?.let { bmp = toBitmap(it, w, h, bmp, src); luma = null }
          val next = if (op.getString("op") == "scale") {
            val f = op.optDouble("f", 2.0)
            Bitmap.createScaledBitmap(bmp, max(1, (w * f).roundToInt()), max(1, (h * f).roundToInt()), true)
          } else {
            val l = (op.optDouble("l", 0.0) * w).toInt(); val t = (op.optDouble("t", 0.0) * h).toInt()
            val r = (op.optDouble("r", 1.0) * w).toInt(); val b = (op.optDouble("b", 1.0) * h).toInt()
            Bitmap.createBitmap(bmp, l, t, max(1, r - l), max(1, b - t))
          }
          if (bmp !== src) bmp.recycle()
          bmp = next; w = next.width; h = next.height
        }
        "gray" -> ensureLuma()
        "gamma" -> { val g = op.optDouble("g", 1.0).toFloat(); val l = ensureLuma(); for (i in l.indices) l[i] = 255f * Math.pow((l[i] / 255f).toDouble(), g.toDouble()).toFloat() }
        "invert" -> { val l = ensureLuma(); for (i in l.indices) l[i] = 255f - l[i] }
        "stretch" -> {
          val l = ensureLuma()
          val sorted = l.copyOf().also { it.sort() }
          val lo = sorted[(op.optDouble("lo", 0.01) * (sorted.size - 1)).toInt()]
          val hi = sorted[(op.optDouble("hi", 0.99) * (sorted.size - 1)).toInt()]
          val span = max(1f, hi - lo)
          for (i in l.indices) l[i] = ((l[i] - lo) / span * 255f).coerceIn(0f, 255f)
        }
        "localnorm" -> {
          // (x − local mean) / local std, mapped back to 0..255: evens out glare on chrome.
          val l = ensureLuma(); val r = op.optInt("r", 15)
          val mean = boxBlur(l, w, h, r)
          val sq = boxBlur(FloatArray(l.size) { l[it] * l[it] }, w, h, r)
          for (i in l.indices) {
            val sd = sqrt(max(1f, sq[i] - mean[i] * mean[i]))
            l[i] = (128f + 48f * (l[i] - mean[i]) / sd).coerceIn(0f, 255f)
          }
        }
        "unsharp" -> {
          val l = ensureLuma(); val r = op.optInt("r", 2); val a = op.optDouble("amount", 1.0).toFloat()
          val blur = boxBlur(l, w, h, r)
          for (i in l.indices) l[i] = (l[i] + a * (l[i] - blur[i])).coerceIn(0f, 255f)
        }
        "adaptive" -> {
          val l = ensureLuma(); val r = op.optInt("r", 15); val c = op.optDouble("c", 7.0).toFloat()
          val mean = boxBlur(l, w, h, r)
          for (i in l.indices) l[i] = if (l[i] > mean[i] - c) 255f else 0f
        }
      }
    }
    luma?.let { bmp = toBitmap(it, w, h, bmp, src) }
    return bmp
  }

  private fun toBitmap(l: FloatArray, w: Int, h: Int, current: Bitmap, src: Bitmap): Bitmap {
    val px = IntArray(w * h) { i -> val v = l[i].roundToInt().coerceIn(0, 255); (0xFF shl 24) or (v shl 16) or (v shl 8) or v }
    val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    out.setPixels(px, 0, w, 0, 0, w, h)
    if (current !== src) current.recycle()
    return out
  }

  /** Separable box blur via running sums, radius r. */
  private fun boxBlur(input: FloatArray, w: Int, h: Int, r: Int): FloatArray {
    val tmp = FloatArray(input.size)
    val out = FloatArray(input.size)
    for (y in 0 until h) {
      var acc = 0f
      val row = y * w
      for (x in -r..r) acc += input[row + min(w - 1, max(0, x))]
      for (x in 0 until w) {
        tmp[row + x] = acc / (2 * r + 1)
        acc += input[row + min(w - 1, x + r + 1)] - input[row + max(0, x - r)]
      }
    }
    for (x in 0 until w) {
      var acc = 0f
      for (y in -r..r) acc += tmp[min(h - 1, max(0, y)) * w + x]
      for (y in 0 until h) {
        out[y * w + x] = acc / (2 * r + 1)
        acc += tmp[min(h - 1, y + r + 1) * w + x] - tmp[max(0, y - r) * w + x]
      }
    }
    return out
  }
}
