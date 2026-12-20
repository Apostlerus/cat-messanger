package kot.core

import android.content.Context
import android.content.pm.ApplicationInfo
import java.io.File
import org.json.JSONObject

/**
 * Настройки для проверок (scripts/androidtest.js): своя сеть и тон вместо микрофона. Читает их только отладочная сборка;
 * выпущенная этого файла не замечает, даже если он есть.
 */
internal object Testing {
  fun options(context: Context): JSONObject? {
    if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0) return null
    val file = File(context.filesDir, "test.json")
    return if (file.exists()) JSONObject(file.readText()) else null
  }
}
