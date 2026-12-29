package com.nakgo.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DevLinks")
public class DevLinksPlugin extends Plugin {
    @PluginMethod
    public void openContact(PluginCall call) {
        String channel = call.getString("channel", "");
        String phone = call.getString("phone", "");
        if (phone == null || !phone.matches("\\+90[0-9]{10}")) {
            call.reject("Invalid phone");
            return;
        }
        Intent intent;
        switch (channel) {
            case "call":
                intent = new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", phone, null));
                break;
            case "whatsapp":
                intent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/" + phone.substring(1)));
                break;
            default:
                call.reject("Invalid channel");
                return;
        }
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException error) {
            call.reject("No handler", error);
        }
    }
}
