package expo.modules.ffexitinfo

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// App health reports (Cath's yes, 2026-12-23): asks Android why this app closed the last few
// times (crash, not responding, out of memory). Android 11 and newer keep that list per app.
// For "not responding" it also returns what the main thread was doing (code names only).
class FFExitInfoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FFExitInfo")

    AsyncFunction("recentExits") {
      val out = mutableListOf<Map<String, Any>>()
      val context = appContext.reactContext
      if (context != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        for (info in manager.getHistoricalProcessExitReasons(null, 0, 10)) {
          val row = mutableMapOf<String, Any>("reason" to info.reason, "at" to info.timestamp.toDouble())
          if (info.reason == ApplicationExitInfo.REASON_ANR) row["trace"] = mainThread(info)
          out.add(row)
        }
      }
      return@AsyncFunction out
    }
  }

  private fun mainThread(info: ApplicationExitInfo): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return ""
    return try {
      val stream = info.traceInputStream ?: return ""
      stream.bufferedReader().useLines { lines ->
        lines.dropWhile { !it.startsWith("\"main\"") }
          .drop(1)
          .takeWhile { it.isNotBlank() }
          .map { it.trim() }
          .filter { it.startsWith("at ") }
          .take(8)
          .joinToString(" ") { it.removePrefix("at ").substringBefore("(") }
      }
    } catch (e: Exception) {
      ""
    }
  }
}
