package app.hortuschess

import android.content.Intent
import android.provider.Settings
import dev.hotwire.core.bridge.BridgeComponent
import dev.hotwire.core.bridge.BridgeDelegate
import dev.hotwire.core.bridge.Message
import dev.hotwire.navigation.destinations.HotwireDestination
import org.json.JSONObject

/**
 * The notifications, from the pages (assets/controllers/notifications_controller.ts):
 *
 * - « register », on every page of a signed-in player: the first time, asks for the right to notify
 *   (Android 13+), then gives the phone's Firebase token, which the page sends to the server;
 * - « status »: whether the phone lets the app notify (the profile's « Notifications »);
 * - « allow »: asks again if Android still may, or opens the app's notification settings;
 * - « dismiss »: takes away the notice with a tag, or all of them (assets/chess/ui/phoneNotices.ts).
 */
class NotificationsComponent(
    name: String,
    private val delegate: BridgeDelegate<HotwireDestination>,
) : BridgeComponent<HotwireDestination>(name, delegate) {

    override fun onReceive(message: Message) {
        val activity = delegate.destination.fragment.activity as? MainActivity ?: return
        when (message.event) {
            "register" -> if (!Push.askedBefore(activity) && Push.canAsk(activity)) {
                Push.markAsked(activity)
                activity.askNotificationPermission { replyWithToken() }
            } else {
                replyWithToken()
            }
            "status" -> replyStatus("status")
            "dismiss" -> {
                val tag = runCatching { JSONObject(message.jsonData).optString("tag") }.getOrDefault("")
                Push.dismiss(activity.applicationContext, tag.ifEmpty { null })
            }
            "allow" -> if (Push.canAsk(activity)) {
                Push.markAsked(activity)
                activity.askNotificationPermission { replyStatus("allow") }
            } else {
                // Refused for good, or turned off by hand: only the phone's settings can bring them back.
                activity.startActivity(
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
                )
                replyStatus("allow")
            }
        }
    }

    private fun replyWithToken() {
        val context = delegate.destination.fragment.context?.applicationContext ?: return
        Push.token(context) { token ->
            val data = JSONObject().put("granted", Push.isAllowed(context))
            token?.let { data.put("token", it) }
            replyTo("register", data.toString())
        }
    }

    private fun replyStatus(event: String) {
        val context = delegate.destination.fragment.context ?: return
        replyTo(event, JSONObject().put("granted", Push.isAllowed(context)).toString())
    }
}
