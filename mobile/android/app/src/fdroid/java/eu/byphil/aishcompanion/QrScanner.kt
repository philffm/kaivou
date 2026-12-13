package eu.byphil.aishcompanion

import androidx.activity.ComponentActivity
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions

/** Reads one QR code with ZXing (asks for the camera the first time). null: nothing was read. Make it while the activity is created. */
class QrScanner(activity: ComponentActivity) {
    private var waiting: ((String?) -> Unit)? = null
    private val launcher = activity.registerForActivityResult(ScanContract()) { result -> waiting?.invoke(result.contents); waiting = null }

    fun scan(onResult: (String?) -> Unit) {
        waiting = onResult
        launcher.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE).setBeepEnabled(false).setOrientationLocked(false).setPrompt(""))
    }
}
