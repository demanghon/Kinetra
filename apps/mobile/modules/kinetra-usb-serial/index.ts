/**
 * USB-C host serial to the GeoTrick sensor (REQ-IMU-019): CDC-ACM port + attach/detach events.
 * Android only, Kinetra dev client / release build: `KinetraUsbSerial` is null in Expo Go, web, iOS.
 */
import { requireOptionalNativeModule } from "expo";

export interface NativeUsbDevice {
  deviceName: string;
  vendorId: number;
  productId: number;
  productName: string | null;
  manufacturerName: string | null;
  hasPermission: boolean;
}

type Events = {
  onDeviceAttached: (d: NativeUsbDevice) => void;
  onDeviceDetached: (d: Pick<NativeUsbDevice, "deviceName" | "vendorId" | "productId">) => void;
};

export interface Subscription {
  remove(): void;
}

export type KinetraUsbSerialModule = {
  addListener<K extends keyof Events>(event: K, listener: Events[K]): Subscription;
  listDevices(): NativeUsbDevice[];
  requestPermission(deviceName: string): Promise<boolean>;
  /** Opens the CDC port with a baud rate and the DTR line; returns a handle. */
  open(deviceName: string, baudRate: number, dtr: boolean): Promise<number>;
  setLineCoding(handle: number, baudRate: number): Promise<void>;
  setControlLines(handle: number, dtr: boolean, rts: boolean): Promise<void>;
  write(handle: number, base64: string, timeoutMs: number): Promise<number>;
  /** Base64 of what arrived within the timeout ("" when nothing). */
  read(handle: number, maxBytes: number, timeoutMs: number): Promise<string>;
  close(handle: number): Promise<void>;
};

export const KinetraUsbSerial = requireOptionalNativeModule<KinetraUsbSerialModule>("KinetraUsbSerial");
