package app.karkhana.mojuri;

import android.os.Build;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** আঙুলের ছাপ, মুখ বা ফোনের নিজের PIN। ছাপের কোনো তথ্য অ্যাপ পায় না, শুধু মিলেছে কি না। */
@CapacitorPlugin(name = "BiometricLock")
public class BiometricLockPlugin extends Plugin {

    // Android 11-এর আগে STRONG ও ফোনের PIN একসঙ্গে চাওয়া যায় না
    private int kinds() {
        int bio = Build.VERSION.SDK_INT >= 30 ? BiometricManager.Authenticators.BIOMETRIC_STRONG : BiometricManager.Authenticators.BIOMETRIC_WEAK;
        return bio | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    }

    private void answer(PluginCall call, boolean ok, String why) {
        JSObject r = new JSObject();
        r.put("ok", ok);
        if (why != null) r.put("why", why);
        call.resolve(r);
    }

    @PluginMethod
    public void verify(PluginCall call) {
        if (BiometricManager.from(getContext()).canAuthenticate(kinds()) != BiometricManager.BIOMETRIC_SUCCESS) { answer(call, false, "none"); return; }
        AppCompatActivity activity = getActivity();
        activity.runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) { answer(call, true, null); }

                @Override
                public void onAuthenticationError(int code, @NonNull CharSequence message) { answer(call, false, "cancelled"); }
            });
            prompt.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle(call.getString("reason", "")).setAllowedAuthenticators(kinds()).build());
        });
    }
}
