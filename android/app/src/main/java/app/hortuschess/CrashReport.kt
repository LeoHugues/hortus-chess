package app.hortuschess

import android.app.Activity
import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.Toast
import androidx.core.content.edit
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * What happened when the app stopped, to understand the crashes nobody sees: a journal of the last events
 * (a crash's stack, the page closed by Android in the background, how the app ended the previous time,
 * from Android's own record on Android 11+), and on the next start after a crash, a dialog that offers to
 * share it (to paste it in a message or an issue).
 */
object CrashReport {
    private const val JOURNAL = "diagnostic.txt"
    private const val MAX_CHARS = 24_000
    private const val PREFS = "crash-report"

    /** At the application's start: a crash's stack is written down before the app closes. */
    fun install(context: Context) {
        val app = context.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching {
                val stack = StringWriter().also { error.printStackTrace(PrintWriter(it)) }.toString()
                write(app, "PLANTAGE (fil ${thread.name})\n$stack")
                app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit(commit = true) { putBoolean("pending", true) }
            }
            previous?.uncaughtException(thread, error)
        }
    }

    /** Something worth knowing, written in the journal (the page reloaded after Android closed it…). */
    fun note(context: Context, event: String) {
        runCatching { write(context.applicationContext, event) }
    }

    /**
     * At the activity's start: how did the app end the previous time? A crash, a frozen app (ANR) or a
     * native crash is written down and offered to share; the other ends (closed by Android to free memory,
     * swiped away) only go in the journal.
     */
    fun check(activity: Activity) {
        val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        var worth = prefs.getBoolean("pending", false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val manager = activity.getSystemService(ActivityManager::class.java)
            val exits = runCatching { manager.getHistoricalProcessExitReasons(activity.packageName, 0, 5) }.getOrDefault(emptyList())
            val seen = prefs.getLong("lastExit", 0)
            val fresh = exits.filter { it.timestamp > seen }.sortedBy { it.timestamp }
            for (exit in fresh) {
                val serious = exit.reason in listOf(ApplicationExitInfo.REASON_CRASH, ApplicationExitInfo.REASON_CRASH_NATIVE, ApplicationExitInfo.REASON_ANR)
                val trace = if (serious) runCatching { exit.traceInputStream?.bufferedReader()?.use { it.readText().take(6_000) } }.getOrNull() else null
                write(activity, "FIN PRÉCÉDENTE : ${reasonName(exit.reason)} à ${time(exit.timestamp)} — ${exit.description ?: ""} (mémoire ${exit.pss / 1024} Mo)" + (trace?.let { "\n$it" } ?: ""))
                if (serious) worth = true
            }
            fresh.lastOrNull()?.let { prefs.edit { putLong("lastExit", it.timestamp) } }
        }
        if (!worth) return
        prefs.edit { putBoolean("pending", false) }
        offer(activity)
    }

    /** The whole journal, headed by the app's and the phone's versions. */
    fun report(context: Context): String {
        val journal = File(context.filesDir, JOURNAL).takeIf { it.exists() }?.readText().orEmpty()
        return buildString {
            appendLine("Hortus Chess ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            appendLine("Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}) · ${Build.MANUFACTURER} ${Build.MODEL}")
            appendLine("WebView ${runCatching { android.webkit.WebView.getCurrentWebViewPackage()?.versionName }.getOrNull() ?: "?"}")
            appendLine()
            append(journal.ifEmpty { "Rien de noté." })
        }
    }

    private fun offer(activity: Activity) {
        if (activity.isFinishing || activity.isDestroyed) return
        MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.crash_title)
            .setMessage(R.string.crash_message)
            .setNegativeButton(R.string.crash_later, null)
            .setNeutralButton(R.string.crash_copy) { _, _ -> copy(activity) }
            .setPositiveButton(R.string.crash_share) { _, _ -> share(activity) }
            .show()
    }

    fun share(activity: Activity) {
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, "Hortus Chess : rapport de plantage")
            putExtra(Intent.EXTRA_TEXT, report(activity))
        }
        activity.startActivity(Intent.createChooser(send, activity.getString(R.string.crash_share)))
    }

    private fun copy(context: Context) {
        val clipboard = context.getSystemService(ClipboardManager::class.java)
        clipboard.setPrimaryClip(ClipData.newPlainText("Hortus Chess", report(context)))
        Toast.makeText(context, R.string.crash_copied, Toast.LENGTH_SHORT).show()
    }

    /** Appends an event, dated; the journal keeps its last 24 000 characters. */
    @Synchronized
    private fun write(context: Context, event: String) {
        val file = File(context.filesDir, JOURNAL)
        val text = (if (file.exists()) file.readText() else "") + "[${time(System.currentTimeMillis())}] $event\n\n"
        file.writeText(text.takeLast(MAX_CHARS))
    }

    private fun time(millis: Long): String = SimpleDateFormat("dd/MM HH:mm:ss", Locale.FRANCE).format(Date(millis))

    private fun reasonName(reason: Int): String = when (reason) {
        ApplicationExitInfo.REASON_CRASH -> "plantage"
        ApplicationExitInfo.REASON_CRASH_NATIVE -> "plantage natif"
        ApplicationExitInfo.REASON_ANR -> "appli figée (ANR)"
        ApplicationExitInfo.REASON_LOW_MEMORY -> "fermée par Android (mémoire)"
        ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "fermée par Android (ressources)"
        ApplicationExitInfo.REASON_USER_REQUESTED -> "fermée par l'utilisateur"
        ApplicationExitInfo.REASON_USER_STOPPED -> "arrêtée par l'utilisateur"
        ApplicationExitInfo.REASON_SIGNALED -> "arrêtée par un signal"
        ApplicationExitInfo.REASON_EXIT_SELF -> "fermée d'elle-même"
        ApplicationExitInfo.REASON_DEPENDENCY_DIED -> "une dépendance s'est arrêtée"
        ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "échec au démarrage"
        ApplicationExitInfo.REASON_PERMISSION_CHANGE -> "permission changée"
        ApplicationExitInfo.REASON_PACKAGE_UPDATED -> "mise à jour installée"
        else -> "autre ($reason)"
    }
}
