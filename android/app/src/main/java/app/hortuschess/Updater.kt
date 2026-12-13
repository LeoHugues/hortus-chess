package app.hortuschess

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import android.widget.Toast
import androidx.core.content.IntentCompat
import androidx.core.content.edit
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlin.concurrent.thread

/**
 * Keeps the app up to date on its own. The latest GitHub release carries the build and its description
 * (`hortus-chess-apk.json`: version, checksum, see docs/android.md); when it is newer than this one, the
 * app downloads it, checks it, and installs it over itself — no need to uninstall: every build is signed
 * with the same key.
 *
 * The first time, Android asks once to allow Hortus Chess to install apps, and to confirm. Then, on
 * Android 12 and later, the next updates install silently when the app goes to the background; the app
 * says so when it starts again ([announce]). « Rechercher une mise à jour » in the profile looks at once
 * (UpdateComponent).
 */
object Updater {
    private const val TAG = "HortusUpdate"
    private const val DESCRIPTION = "hortus-chess-apk.json"
    private const val CHECK_EVERY_MS = 30 * 60 * 1000L

    /** What a check found: [status] is latest, offered, busy or failed; [version] the newest build's name. */
    class Result(val status: String, val version: String? = null)

    @Volatile private var busy = false
    /** Downloaded and checked, waiting for the app to go to the background to be installed silently. */
    @Volatile private var ready: File? = null
    @Volatile private var readyVersion: String? = null

    /**
     * Is there a newer build on the server? On every return to the app, at most every half hour (a failed
     * check does not count); [now] when the player asks, and then the update is offered at once, even one
     * that could have waited to install silently. [onResult] is called on the main thread.
     */
    fun check(activity: Activity, now: Boolean = false, onResult: ((Result) -> Unit)? = null) {
        val prefs = activity.getSharedPreferences("updater", Context.MODE_PRIVATE)
        fun answer(result: Result) = activity.runOnUiThread { onResult?.invoke(result) }
        if (busy) return answer(Result("busy"))
        ready?.let { apk ->
            if (now) {
                activity.runOnUiThread { offer(activity, apk, readyVersion.orEmpty()) }
                answer(Result("offered", readyVersion))
            }
            return
        }
        if (!now && System.currentTimeMillis() - prefs.getLong("checkedAt", 0) < CHECK_EVERY_MS) return
        busy = true

        val context = activity.applicationContext
        val releases = BuildConfig.RELEASES_URL
        thread(name = "hortus-update") {
            try {
                val latest = JSONObject(read("$releases/$DESCRIPTION"))
                val version = latest.optString("versionName")
                if (latest.getLong("versionCode") <= BuildConfig.VERSION_CODE) {
                    prefs.edit { putLong("checkedAt", System.currentTimeMillis()) }
                    answer(Result("latest", version))
                    return@thread
                }

                val apk = File(context.cacheDir, "hortus-chess-update.apk")
                download("$releases/" + latest.optString("file", "hortus-chess.apk"), apk)
                if (!sha256(apk).equals(latest.getString("sha256"), ignoreCase = true)) {
                    apk.delete()
                    throw IllegalStateException("la version $version téléchargée ne correspond pas à son empreinte")
                }
                prefs.edit { putLong("checkedAt", System.currentTimeMillis()) }

                if (!now && canInstallSilently(context)) {
                    ready = apk
                    readyVersion = version
                    CrashReport.note(context, "Mise à jour $version téléchargée, installée à la sortie de l'appli")
                } else {
                    activity.runOnUiThread { offer(activity, apk, version) }
                    answer(Result("offered", version))
                }
            } catch (e: Exception) {
                Log.i(TAG, "No update: ${e.message}")
                CrashReport.note(context, "Recherche de mise à jour impossible : ${e.message}")
                answer(Result("failed"))
            } finally {
                busy = false
            }
        }
    }

    /** At the start: the app has just been updated? It says so (a silent update would go unnoticed). */
    fun announce(activity: Activity) {
        val prefs = activity.getSharedPreferences("updater", Context.MODE_PRIVATE)
        val before = prefs.getInt("runningVersion", 0)
        if (before == BuildConfig.VERSION_CODE) return
        prefs.edit { putInt("runningVersion", BuildConfig.VERSION_CODE) }
        if (before == 0) return
        CrashReport.note(activity, "Mise à jour installée : ${BuildConfig.VERSION_NAME}")
        Toast.makeText(activity, activity.getString(R.string.update_done, BuildConfig.VERSION_NAME), Toast.LENGTH_LONG).show()
    }

    /** The app goes to the background: a build waiting to be installed silently is installed now. */
    fun installIfReady(context: Context) {
        val apk = ready ?: return
        ready = null
        readyVersion = null
        install(context.applicationContext, apk)
    }

    /** Asks before installing: Android will ask too, the first time. */
    private fun offer(activity: Activity, apk: File, versionName: String) {
        if (activity.isFinishing || activity.isDestroyed) return
        MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.update_title)
            .setMessage(activity.getString(R.string.update_message, versionName))
            .setNegativeButton(R.string.update_later, null)
            .setPositiveButton(R.string.update_install) { _, _ ->
                Toast.makeText(activity, R.string.update_installing, Toast.LENGTH_SHORT).show()
                install(activity.applicationContext, apk)
            }
            .show()
    }

    /**
     * Android 12+ installs an update without asking when the app installed itself before and may
     * install apps: from the second update on.
     */
    private fun canInstallSilently(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
        if (!context.packageManager.canRequestPackageInstalls()) return false
        return runCatching {
            context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName == context.packageName
        }.getOrDefault(false)
    }

    private fun install(context: Context, apk: File) {
        thread(name = "hortus-install") {
            try {
                val installer = context.packageManager.packageInstaller
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                    setAppPackageName(context.packageName)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                    }
                }
                val sessionId = installer.createSession(params)
                installer.openSession(sessionId).use { session ->
                    session.openWrite("hortus-chess.apk", 0, apk.length()).use { output ->
                        apk.inputStream().use { it.copyTo(output) }
                        session.fsync(output)
                    }
                    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                        (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
                    val callback = PendingIntent.getBroadcast(context, sessionId, Intent(context, UpdateReceiver::class.java), flags)
                    session.commit(callback.intentSender)
                }
            } catch (e: Exception) {
                Log.w(TAG, "Update could not be installed", e)
                CrashReport.note(context, "Mise à jour non installée : ${e.message}")
            }
        }
    }

    private fun read(url: String): String =
        connect(url).run { inputStream.bufferedReader().use { it.readText() }.also { disconnect() } }

    private fun download(url: String, to: File) {
        val connection = connect(url)
        try {
            connection.inputStream.use { input -> to.outputStream().use { input.copyTo(it) } }
        } finally {
            connection.disconnect()
        }
    }

    private fun connect(url: String): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 60_000
            setRequestProperty("Cache-Control", "no-cache")
            if (responseCode !in 200..299) {
                disconnect()
                throw IllegalStateException("HTTP $responseCode for $url")
            }
        }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}

/** What Android says about an update being installed. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            // The first time: Android shows its own confirmation (and asks to allow installing apps).
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java) ?: return
                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            PackageInstaller.STATUS_SUCCESS -> Log.i("HortusUpdate", "Updated")
            else -> {
                val why = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
                Log.w("HortusUpdate", "Update failed: $why")
                CrashReport.note(context, "Échec de l'installation de la mise à jour : $why")
            }
        }
    }
}
