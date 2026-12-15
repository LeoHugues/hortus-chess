package app.hortuschess

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.lang.ref.WeakReference

/**
 * The notifications (« À toi de jouer »), pushed by the server through Firebase Cloud Messaging
 * (src/Notification/PushSender.php): Android wakes the app for them, even asleep, which a job asking the
 * server every quarter of an hour never gets once the app is seldom opened.
 *
 * The messages carry data only (title, body, path, tag): the app shows them itself, except when the
 * page they lead to is already on screen. One with « cancel » takes a notice back. A tap opens that page. The page on screen, whichever it is, is told.
 *
 * Without app/google-services.json (a build for the Wi-Fi), there is no Firebase: no token, no notice.
 */
object Push {
    private const val CHANNEL_TURN = "turn"
    private const val EXTRA_PATH = "app.hortuschess.PATH"
    private val PATH = Regex("^/[A-Za-z0-9/_-]*$")

    /** The app on screen, if it is: the page it shows decides whether a notice is worth showing. */
    private var visible = WeakReference<MainActivity>(null)

    fun setUp(context: Context) {
        val channel = NotificationChannel(CHANNEL_TURN, context.getString(R.string.notification_channel_turn), NotificationManager.IMPORTANCE_HIGH)
        channel.description = context.getString(R.string.notification_channel_turn_description)
        context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
    }

    fun isAvailable(context: Context) = FirebaseApp.getApps(context).isNotEmpty()

    fun isAllowed(context: Context): Boolean {
        val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        return granted && NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    /** Whether Android may still show its own question (Android 13+): once, then again after a first « no ». */
    fun canAsk(activity: MainActivity): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || isAllowed(activity)) return false
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            return false // allowed, but turned off in the settings: only they can turn it back on
        }
        return !askedBefore(activity) || activity.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)
    }

    fun askedBefore(context: Context) = prefs(context).getBoolean("asked", false)

    fun markAsked(context: Context) = prefs(context).edit { putBoolean("asked", true) }

    /** The phone's Firebase token, for the server; null without Firebase or without a network. */
    fun token(context: Context, callback: (String?) -> Unit) {
        if (!isAvailable(context)) return callback(null)
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            callback(if (task.isSuccessful) task.result else null)
        }
    }

    fun onScreen(activity: MainActivity) {
        visible = WeakReference(activity)
    }

    fun offScreen(activity: MainActivity) {
        if (visible.get() === activity) visible.clear()
    }

    /** A message from the server (on Firebase's thread). */
    fun receive(context: Context, data: Map<String, String>) {
        // The server takes a notice back: the game was seen, or played elsewhere (PushSender::withdraw).
        data["cancel"]?.let { tag ->
            dismiss(context, tag)
            Handler(Looper.getMainLooper()).post { visible.get()?.tellNews() }
            return
        }
        val title = data["title"] ?: return
        val body = data["body"].orEmpty()
        val path = data["path"]?.takeIf { PATH.matches(it) } ?: "/"
        val tag = data["tag"] ?: path
        // The profile's test notice is asked for from the app on screen: always shown.
        val test = data["channel"] == "test"
        Handler(Looper.getMainLooper()).post {
            // The game is on screen already: the board says it better.
            val showing = visible.get()?.currentLocation()?.let { Uri.parse(it).path }
            if (test || showing != path) show(context, title, body, path, tag)
            visible.get()?.tellNews()
        }
    }

    private fun show(context: Context, title: String, body: String, path: String, tag: String) {
        if (!isAllowed(context)) return
        val open = Intent(context, MainActivity::class.java)
            .putExtra(EXTRA_PATH, path)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val tap = PendingIntent.getActivity(context, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, CHANNEL_TURN)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.clay))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(tag, 0, notification)
        } catch (e: SecurityException) {
            // The permission was taken back meanwhile: never mind.
        }
    }

    /** Takes a notice away: the one with that tag, or all of them but the profile's test. */
    fun dismiss(context: Context, tag: String?) {
        val manager = NotificationManagerCompat.from(context)
        if (tag != null) return manager.cancel(tag, 0)
        manager.activeNotifications.filter { it.tag != "test" }.forEach { manager.cancel(it.tag, it.id) }
    }

    /** The page a tapped notification leads to, on the app's own server; null for any other intent. */
    fun pageOf(intent: Intent?): String? {
        val path = intent?.getStringExtra(EXTRA_PATH)?.takeIf { PATH.matches(it) } ?: return null
        return BuildConfig.SERVER_URL + path
    }

    private fun prefs(context: Context) = context.getSharedPreferences("notifications", Context.MODE_PRIVATE)
}

/** Firebase's messages: the server's notices, shown by [Push]. */
class HortusMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        Push.receive(applicationContext, message.data)
    }

    override fun onNewToken(token: String) {
        // Given to the server by the next page the app shows (NotificationsComponent, « register »).
    }
}
