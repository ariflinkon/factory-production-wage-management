package app.karkhana.mojuri;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.OutputStream;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** ফোনে আগে জোড়া দেওয়া Bluetooth thermal প্রিন্টারে ESC/POS পাঠায়। নতুন যন্ত্র খোঁজে না, তাই location অনুমতি লাগে না। */
@CapacitorPlugin(name = "ThermalPrinter", permissions = @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT }))
public class ThermalPrinterPlugin extends Plugin {

    private static final UUID SERIAL = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private boolean allowed() { return Build.VERSION.SDK_INT < 31 || getPermissionState("bluetooth") == PermissionState.GRANTED; }

    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    @PluginMethod
    public void list(PluginCall call) {
        if (allowed()) found(call);
        else requestPermissionForAlias("bluetooth", call, "listed");
    }

    @PermissionCallback
    private void listed(PluginCall call) {
        if (allowed()) found(call);
        else call.reject("permission", "PERMISSION");
    }

    private void found(PluginCall call) {
        BluetoothAdapter a = adapter();
        if (a == null || !a.isEnabled()) { call.reject("off", "OFF"); return; }
        JSArray devices = new JSArray();
        try {
            for (BluetoothDevice d : a.getBondedDevices()) {
                JSObject o = new JSObject();
                o.put("address", d.getAddress());
                o.put("name", d.getName() == null ? d.getAddress() : d.getName());
                devices.put(o);
            }
        } catch (SecurityException e) { call.reject("permission", "PERMISSION"); return; }
        JSObject r = new JSObject();
        r.put("devices", devices);
        call.resolve(r);
    }

    @PluginMethod
    public void print(PluginCall call) {
        String address = call.getString("address");
        String data = call.getString("data");
        BluetoothAdapter a = adapter();
        if (address == null || data == null) { call.reject("data"); return; }
        if (!allowed()) { call.reject("permission", "PERMISSION"); return; }
        if (a == null || !a.isEnabled()) { call.reject("off", "OFF"); return; }
        worker.execute(() -> {
            byte[] b = Base64.decode(data, Base64.DEFAULT);
            try (BluetoothSocket s = a.getRemoteDevice(address).createRfcommSocketToServiceRecord(SERIAL)) {
                s.connect();
                OutputStream out = s.getOutputStream();
                // সস্তা প্রিন্টারের buffer ছোট; একবারে সব পাঠালে মাঝখান থেকে লেখা হারায়
                for (int i = 0; i < b.length; i += 512) { out.write(b, i, Math.min(512, b.length - i)); out.flush(); Thread.sleep(20); }
                Thread.sleep(800);
                call.resolve();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                call.reject("stopped", "FAILED");
            } catch (Exception e) {
                call.reject("failed", "FAILED");
            }
        });
    }

    @Override
    protected void handleOnDestroy() { worker.shutdown(); }
}
