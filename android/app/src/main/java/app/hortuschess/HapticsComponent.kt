package app.hortuschess

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.VibrationEffect.Composition
import android.os.Vibrator
import android.os.VibratorManager
import dev.hotwire.core.bridge.BridgeComponent
import dev.hotwire.core.bridge.BridgeDelegate
import dev.hotwire.core.bridge.Message
import dev.hotwire.navigation.destinations.HotwireDestination
import org.json.JSONObject

/**
 * The phone's own vibrations for the pages' cues, by name (assets/chess/infrastructure/WebFeedback.ts):
 * a tap in the menus, a move, a capture, a check, a solved puzzle, a mistake, the end of a game.
 * Played with the vibrator's primitives (real clicks, rises and thuds) when the phone has them,
 * otherwise as a waveform with its strengths. The player's "Vibrations" setting is applied by the page.
 */
class HapticsComponent(
    name: String,
    private val delegate: BridgeDelegate<HotwireDestination>,
) : BridgeComponent<HotwireDestination>(name, delegate) {

    override fun onReceive(message: Message) {
        if (message.event != "vibrate") return
        val cue = runCatching { JSONObject(message.jsonData).optString("cue", "tick") }.getOrDefault("tick")
        val context = delegate.destination.fragment.context ?: return
        Haptics.play(context, cue)
    }
}

object Haptics {
    /** A primitive of a composition: which one, how strong (0–1), after how long (ms). */
    private class Step(val primitive: Int, val scale: Float, val delay: Int = 0)

    private val compositions: Map<String, List<Step>> = mapOf(
        "tick" to listOf(Step(Composition.PRIMITIVE_TICK, 0.5f)),
        "select" to listOf(Step(Composition.PRIMITIVE_TICK, 0.8f)),
        "toggle" to listOf(Step(Composition.PRIMITIVE_CLICK, 0.5f), Step(Composition.PRIMITIVE_TICK, 0.8f, 50)),
        "move" to listOf(Step(Composition.PRIMITIVE_CLICK, 0.6f)),
        "capture" to listOf(Step(Composition.PRIMITIVE_CLICK, 1f), Step(Composition.PRIMITIVE_TICK, 0.6f, 40)),
        "castle" to listOf(Step(Composition.PRIMITIVE_CLICK, 0.6f), Step(Composition.PRIMITIVE_CLICK, 0.6f, 80)),
        "check" to listOf(Step(Composition.PRIMITIVE_CLICK, 1f), Step(Composition.PRIMITIVE_CLICK, 0.8f, 60)),
        "success" to listOf(
            Step(Composition.PRIMITIVE_QUICK_RISE, 0.7f),
            Step(Composition.PRIMITIVE_CLICK, 1f, 30),
            Step(Composition.PRIMITIVE_CLICK, 0.6f, 70),
        ),
        "error" to listOf(Step(Composition.PRIMITIVE_THUD, 0.8f), Step(Composition.PRIMITIVE_THUD, 0.6f, 90)),
        "warning" to listOf(Step(Composition.PRIMITIVE_THUD, 0.6f), Step(Composition.PRIMITIVE_THUD, 0.6f, 110)),
        "heavy" to listOf(Step(Composition.PRIMITIVE_THUD, 1f)),
        "notify" to listOf(Step(Composition.PRIMITIVE_CLICK, 0.7f), Step(Composition.PRIMITIVE_CLICK, 0.9f, 80)),
        "end" to listOf(Step(Composition.PRIMITIVE_SLOW_RISE, 0.7f), Step(Composition.PRIMITIVE_THUD, 1f, 40)),
    )

    /** For phones without primitives: [durations] and [strengths] (1–255), off/on in turn. */
    private val waveforms: Map<String, Pair<LongArray, IntArray>> = mapOf(
        "tick" to (longArrayOf(0, 8) to intArrayOf(0, 80)),
        "select" to (longArrayOf(0, 10) to intArrayOf(0, 120)),
        "toggle" to (longArrayOf(0, 12, 40, 16) to intArrayOf(0, 120, 0, 180)),
        "move" to (longArrayOf(0, 12) to intArrayOf(0, 140)),
        "capture" to (longArrayOf(0, 18, 30, 10) to intArrayOf(0, 255, 0, 120)),
        "castle" to (longArrayOf(0, 12, 70, 12) to intArrayOf(0, 150, 0, 150)),
        "check" to (longArrayOf(0, 14, 45, 14) to intArrayOf(0, 255, 0, 200)),
        "success" to (longArrayOf(0, 16, 50, 16, 50, 32) to intArrayOf(0, 140, 0, 200, 0, 255)),
        "error" to (longArrayOf(0, 30, 70, 30) to intArrayOf(0, 230, 0, 170)),
        "warning" to (longArrayOf(0, 20, 90, 20) to intArrayOf(0, 170, 0, 170)),
        "heavy" to (longArrayOf(0, 30) to intArrayOf(0, 255)),
        "notify" to (longArrayOf(0, 12, 60, 14) to intArrayOf(0, 170, 0, 230)),
        "end" to (longArrayOf(0, 20, 20, 20, 20, 40) to intArrayOf(0, 60, 0, 140, 0, 255)),
    )

    fun play(context: Context, cue: String) {
        val vibrator = vibrator(context) ?: return
        if (!vibrator.hasVibrator()) return

        val steps = compositions[cue] ?: compositions.getValue("tick")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
            vibrator.areAllPrimitivesSupported(*steps.map { it.primitive }.distinct().toIntArray())
        ) {
            val composition = VibrationEffect.startComposition()
            steps.forEach { composition.addPrimitive(it.primitive, it.scale, it.delay) }
            vibrator.vibrate(composition.compose())
            return
        }

        val (timings, amplitudes) = waveforms[cue] ?: waveforms.getValue("tick")
        vibrator.vibrate(
            if (vibrator.hasAmplitudeControl()) VibrationEffect.createWaveform(timings, amplitudes, -1)
            else VibrationEffect.createWaveform(timings, -1)
        )
    }

    private fun vibrator(context: Context): Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            context.getSystemService(Vibrator::class.java)
        }
}
