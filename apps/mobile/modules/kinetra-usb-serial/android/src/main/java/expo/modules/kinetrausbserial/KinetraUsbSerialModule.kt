package expo.modules.kinetrausbserial

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbEndpoint
import android.hardware.usb.UsbInterface
import android.hardware.usb.UsbManager
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * USB-C host serial to the GeoTrick sensor (REQ-IMU-019): a minimal CDC-ACM driver (line coding,
 * DTR/RTS, bulk read/write) on Android's USB host API, plus attach/detach events. The Nordic DFU
 * protocol itself lives in TypeScript (src/domain/usb-dfu.ts).
 */
class KinetraUsbSerialModule : Module() {
  private val connections = ConcurrentHashMap<Int, CdcConnection>()
  private val nextHandle = AtomicInteger(1)
  private val pendingPermissions = ConcurrentHashMap<String, MutableList<Promise>>()
  private var receiver: BroadcastReceiver? = null

  private fun context(): Context =
    appContext.reactContext?.applicationContext
      ?: throw CodedException("ERR_NO_CONTEXT", "Contexte Android indisponible", null)

  private fun usb(): UsbManager = context().getSystemService(Context.USB_SERVICE) as UsbManager

  private fun findDevice(deviceName: String): UsbDevice =
    usb().deviceList[deviceName]
      ?: throw CodedException("ERR_NO_DEVICE", "Capteur débranché ($deviceName)", null)

  private fun connection(handle: Int): CdcConnection =
    connections[handle] ?: throw CodedException("ERR_CLOSED", "Port série fermé", null)

  private fun describe(d: UsbDevice): Map<String, Any?> {
    val usb = usb()
    return mapOf(
      "deviceName" to d.deviceName,
      "vendorId" to d.vendorId,
      "productId" to d.productId,
      "productName" to runCatching { d.productName }.getOrNull(),
      "manufacturerName" to runCatching { d.manufacturerName }.getOrNull(),
      "hasPermission" to usb.hasPermission(d)
    )
  }

  @Suppress("DEPRECATION")
  private fun deviceExtra(intent: Intent): UsbDevice? =
    if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
    else intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)

  private fun registerReceiver() {
    val ctx = context()
    val r = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) {
        val device = deviceExtra(intent)
        when (intent.action) {
          UsbManager.ACTION_USB_DEVICE_ATTACHED -> device?.let { sendEvent("onDeviceAttached", describe(it)) }
          UsbManager.ACTION_USB_DEVICE_DETACHED -> device?.let { d ->
            connections.entries.removeIf { (_, conn) ->
              (conn.device.deviceName == d.deviceName).also { if (it) conn.close() }
            }
            sendEvent("onDeviceDetached", mapOf("deviceName" to d.deviceName, "vendorId" to d.vendorId, "productId" to d.productId))
          }
          ACTION_PERMISSION -> {
            val granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
            val keys = if (device != null) listOf(device.deviceName) else pendingPermissions.keys.toList()
            for (k in keys) pendingPermissions.remove(k)?.forEach { it.resolve(granted || runCatching { usb().deviceList[k]?.let(usb()::hasPermission) }.getOrNull() == true) }
          }
        }
      }
    }
    val filter = IntentFilter().apply {
      addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED)
      addAction(UsbManager.ACTION_USB_DEVICE_DETACHED)
      addAction(ACTION_PERMISSION)
    }
    if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(r, filter, Context.RECEIVER_NOT_EXPORTED)
    else ctx.registerReceiver(r, filter)
    receiver = r
  }

  override fun definition() = ModuleDefinition {
    Name("KinetraUsbSerial")
    Events("onDeviceAttached", "onDeviceDetached")

    OnCreate { runCatching { registerReceiver() } }

    OnDestroy {
      connections.values.forEach { it.close() }
      connections.clear()
      receiver?.let { r -> runCatching { context().unregisterReceiver(r) } }
      receiver = null
    }

    // Kinetra opened (or brought back) by plugging the sensor: USB_DEVICE_ATTACHED activity intent.
    OnNewIntent { intent ->
      if (intent.action == UsbManager.ACTION_USB_DEVICE_ATTACHED) deviceExtra(intent)?.let { sendEvent("onDeviceAttached", describe(it)) }
    }

    Function("listDevices") { usb().deviceList.values.map { describe(it) } }

    AsyncFunction("requestPermission") { deviceName: String, promise: Promise ->
      val device = findDevice(deviceName)
      if (usb().hasPermission(device)) {
        promise.resolve(true)
        return@AsyncFunction
      }
      pendingPermissions.getOrPut(deviceName) { mutableListOf() }.add(promise)
      val ctx = context()
      val intent = Intent(ACTION_PERMISSION).setPackage(ctx.packageName)
      val flags = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
      usb().requestPermission(device, PendingIntent.getBroadcast(ctx, 0, intent, flags))
    }

    AsyncFunction("open") { deviceName: String, baudRate: Int, dtr: Boolean ->
      val device = findDevice(deviceName)
      if (!usb().hasPermission(device)) throw CodedException("ERR_PERMISSION", "Autorisation USB refusée", null)
      val conn = CdcConnection.open(usb(), device)
      conn.setLineCoding(baudRate)
      conn.setControlLines(dtr, false)
      val handle = nextHandle.getAndIncrement()
      connections[handle] = conn
      handle
    }

    AsyncFunction("setLineCoding") { handle: Int, baudRate: Int -> connection(handle).setLineCoding(baudRate) }

    AsyncFunction("setControlLines") { handle: Int, dtr: Boolean, rts: Boolean -> connection(handle).setControlLines(dtr, rts) }

    AsyncFunction("write") { handle: Int, base64: String, timeoutMs: Int ->
      connection(handle).write(Base64.decode(base64, Base64.NO_WRAP), timeoutMs)
    }

    AsyncFunction("read") { handle: Int, maxBytes: Int, timeoutMs: Int ->
      Base64.encodeToString(connection(handle).read(maxBytes, timeoutMs), Base64.NO_WRAP)
    }

    AsyncFunction("close") { handle: Int ->
      connections.remove(handle)?.close()
      Unit
    }
  }

  companion object {
    const val ACTION_PERMISSION = "com.kinetra.app.USB_PERMISSION"
  }
}

/** CDC-ACM: control interface (class 0x02, line coding / control lines) + data interface (0x0A, bulk). */
class CdcConnection private constructor(
  val device: UsbDevice,
  private val conn: UsbDeviceConnection,
  private val control: UsbInterface?,
  private val data: UsbInterface,
  private val inEp: UsbEndpoint,
  private val outEp: UsbEndpoint
) {
  private val controlIndex = control?.id ?: 0

  fun setLineCoding(baud: Int) {
    val b = byteArrayOf(
      (baud and 0xff).toByte(), (baud shr 8 and 0xff).toByte(), (baud shr 16 and 0xff).toByte(), (baud shr 24 and 0xff).toByte(),
      0, 0, 8 // 1 stop bit, no parity, 8 data bits
    )
    check(conn.controlTransfer(REQTYPE_CLASS_INTERFACE_OUT, SET_LINE_CODING, 0, controlIndex, b, b.size, 1000) >= 0) { "SET_LINE_CODING refusé" }
  }

  fun setControlLines(dtr: Boolean, rts: Boolean) {
    val value = (if (dtr) 1 else 0) or (if (rts) 2 else 0)
    check(conn.controlTransfer(REQTYPE_CLASS_INTERFACE_OUT, SET_CONTROL_LINE_STATE, value, controlIndex, null, 0, 1000) >= 0) { "SET_CONTROL_LINE_STATE refusé" }
  }

  fun write(bytes: ByteArray, timeoutMs: Int): Int {
    var offset = 0
    while (offset < bytes.size) {
      val len = minOf(16384, bytes.size - offset)
      val n = conn.bulkTransfer(outEp, bytes, offset, len, timeoutMs)
      if (n < 0) throw CodedException("ERR_WRITE", "Écriture USB impossible (capteur débranché ?)", null)
      offset += n
    }
    return offset
  }

  /** Returns what arrived within the timeout (possibly nothing). */
  fun read(maxBytes: Int, timeoutMs: Int): ByteArray {
    val buf = ByteArray(maxOf(maxBytes, inEp.maxPacketSize))
    val n = conn.bulkTransfer(inEp, buf, buf.size, timeoutMs)
    return if (n <= 0) ByteArray(0) else buf.copyOf(n)
  }

  fun close() {
    runCatching { control?.let(conn::releaseInterface) }
    runCatching { conn.releaseInterface(data) }
    runCatching { conn.close() }
  }

  companion object {
    private const val REQTYPE_CLASS_INTERFACE_OUT = 0x21
    private const val SET_LINE_CODING = 0x20
    private const val SET_CONTROL_LINE_STATE = 0x22

    fun open(usb: UsbManager, device: UsbDevice): CdcConnection {
      var control: UsbInterface? = null
      var data: UsbInterface? = null
      var inEp: UsbEndpoint? = null
      var outEp: UsbEndpoint? = null
      for (i in 0 until device.interfaceCount) {
        val itf = device.getInterface(i)
        when (itf.interfaceClass) {
          UsbConstants.USB_CLASS_COMM -> if (control == null) control = itf
          UsbConstants.USB_CLASS_CDC_DATA -> if (data == null) {
            for (e in 0 until itf.endpointCount) {
              val ep = itf.getEndpoint(e)
              if (ep.type != UsbConstants.USB_ENDPOINT_XFER_BULK) continue
              if (ep.direction == UsbConstants.USB_DIR_IN) inEp = ep else outEp = ep
            }
            if (inEp != null && outEp != null) data = itf
          }
        }
      }
      if (data == null || inEp == null || outEp == null) throw CodedException("ERR_NOT_CDC", "Pas de port série USB sur ce périphérique", null)
      val conn = usb.openDevice(device) ?: throw CodedException("ERR_OPEN", "Ouverture USB impossible", null)
      control?.let { conn.claimInterface(it, true) }
      if (!conn.claimInterface(data, true)) {
        conn.close()
        throw CodedException("ERR_CLAIM", "Port série USB occupé", null)
      }
      return CdcConnection(device, conn, control, data, inEp, outEp)
    }
  }
}
