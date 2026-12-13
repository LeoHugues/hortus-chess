package app.hortuschess

import dev.hotwire.core.bridge.BridgeComponent
import dev.hotwire.core.bridge.BridgeDelegate
import dev.hotwire.core.bridge.Message
import dev.hotwire.navigation.destinations.HotwireDestination

/** « Rapport de diagnostic » in the profile (assets/controllers/diagnostic_controller.ts): shares the journal. */
class DiagnosticComponent(
    name: String,
    private val delegate: BridgeDelegate<HotwireDestination>,
) : BridgeComponent<HotwireDestination>(name, delegate) {

    override fun onReceive(message: Message) {
        if (message.event != "share") return
        val activity = delegate.destination.fragment.activity ?: return
        CrashReport.share(activity)
    }
}
