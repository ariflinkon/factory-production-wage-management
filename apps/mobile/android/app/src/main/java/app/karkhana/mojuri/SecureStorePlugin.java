package app.karkhana.mojuri;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** লগইনের token ও চাবি: Android Keystore-এর key দিয়ে AES-GCM-এ encrypted। key ফোন থেকে বের হয় না। */
@CapacitorPlugin(name = "SecureStore")
public class SecureStorePlugin extends Plugin {

    private static final String ALIAS = "karkhana.store";
    private static final int IV = 12;

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("secure", Context.MODE_PRIVATE);
    }

    private SecretKey key() throws GeneralSecurityException, java.io.IOException {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        SecretKey k = (SecretKey) ks.getKey(ALIAS, null);
        if (k != null) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(
            new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return g.generateKey();
    }

    @PluginMethod
    public synchronized void get(PluginCall call) {
        String name = call.getString("key");
        if (name == null) { call.reject("key"); return; }
        JSObject out = new JSObject();
        String saved = prefs().getString(name, null);
        if (saved != null) {
            try {
                byte[] b = Base64.decode(saved, Base64.NO_WRAP);
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, b, 0, IV));
                out.put("value", new String(c.doFinal(Arrays.copyOfRange(b, IV, b.length)), StandardCharsets.UTF_8));
            } catch (Exception e) {
                // key হারালে পুরোনো লেখা আর পড়া যায় না; আবার login করলেই চলে
                prefs().edit().remove(name).apply();
            }
        }
        if (!out.has("value")) out.put("value", JSObject.NULL);
        call.resolve(out);
    }

    @PluginMethod
    public synchronized void set(PluginCall call) {
        String name = call.getString("key");
        String value = call.getString("value");
        if (name == null || value == null) { call.reject("key"); return; }
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = c.getIV();
            byte[] body = c.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] all = Arrays.copyOf(iv, iv.length + body.length);
            System.arraycopy(body, 0, all, iv.length, body.length);
            prefs().edit().putString(name, Base64.encodeToString(all, Base64.NO_WRAP)).commit();
            call.resolve();
        } catch (Exception e) {
            call.reject("store");
        }
    }

    @PluginMethod
    public synchronized void remove(PluginCall call) {
        String name = call.getString("key");
        if (name != null) prefs().edit().remove(name).commit();
        call.resolve();
    }
}
