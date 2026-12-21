package kot.core

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import java.io.File
import org.json.JSONObject

/**
 * Обновление Kot. Собирает APK ядро (core/apkupdates.js), а ставит его сам Android, и только после того, как человек
 * нажал «Обновить». Android тоже может спросить согласия.
 */
internal object Installer {
  /** Какую версию ставим по просьбе человека: после установки о ней скажет уведомление. */
  private const val UPDATING = "kot.updating"

  /** Платная ли сеть: мобильная или точка доступа с другого телефона. Сети нет — тоже да: качать всё равно не из чего. */
  fun metered(context: Context): Boolean {
    val net = context.getSystemService(ConnectivityManager::class.java)
    val now = net.getNetworkCapabilities(net.activeNetwork) ?: return true
    if (now.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)) return false
    // VPN часто называет себя платной сетью, даже когда под ней Wi-Fi: смотрим, что под ней
    if (!now.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return true
    @Suppress("DEPRECATION")
    return net.allNetworks.mapNotNull(net::getNetworkCapabilities).none {
      !it.hasTransport(NetworkCapabilities.TRANSPORT_VPN) && it.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) && it.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }
  }

  /** Встанет ли этот APK поверх нас: тот же Kot, новее, подписан тем же ключом и годится этой версии Android. */
  fun fit(context: Context, path: String): Boolean {
    val manager = context.packageManager
    val own = manager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
    // Android 10 и старше читает подпись из файла, только если просить её и по-старому
    @Suppress("DEPRECATION") val next = manager.getPackageArchiveInfo(path, PackageManager.GET_SIGNING_CERTIFICATES or PackageManager.GET_SIGNATURES)
    val needs = next?.applicationInfo?.minSdkVersion ?: Int.MAX_VALUE
    val signed = next?.let(::signers)
    val fits = next != null && next.packageName == own.packageName && next.longVersionCode > own.longVersionCode && needs <= Build.VERSION.SDK_INT && signed != null && signed == signers(own)
    if (!fits) Log.w("Kot", "новая версия не подходит: ${next?.packageName} ${next?.versionName}, нужен Android $needs, подпись ${if (signed == null) "не прочиталась" else if (signed == signers(own)) "наша" else "чужая"}")
    return fits
  }

  private fun signers(info: PackageInfo): Set<String>? = info.signingInfo?.apkContentsSigners?.map { it.toCharsString() }?.toSet()

  /** Разрешил ли человек Kot ставить приложения. Без этого Android не поставит и обновление самого Kot. */
  fun allowed(context: Context) = context.packageManager.canRequestPackageInstalls()

  /** Открыть настройки системы, где это разрешают. */
  fun ask(context: Context) =
    context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))

  /** Отдать APK системе. Чем кончилось, она скажет KotInstalled. */
  fun install(context: Context, path: String, version: String) {
    val file = File(path)
    val installer = context.packageManager.packageInstaller
    // Прошлую попытку человек мог оставить без ответа
    for (old in installer.mySessions) runCatching { installer.abandonSession(old.sessionId) }
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(context.packageName)
    params.setSize(file.length())
    // Своё обновление Android 12 и новее может поставить без вопроса
    if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    val id = installer.createSession(params)
    try {
      installer.openSession(id).use { session ->
        session.openWrite("kot", 0, file.length()).use { out ->
          file.inputStream().use { it.copyTo(out, 1 shl 16) }
          session.fsync(out)
        }
        Prefs.set(context, UPDATING, version)
        // В ответ система допишет, чем кончилось, поэтому просьба изменяемая; прийти она может только нам
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
        session.commit(PendingIntent.getBroadcast(context, id, Intent(context, KotInstalled::class.java), flags).intentSender)
      }
    } catch (err: Exception) {
      Prefs.set(context, UPDATING, null)
      runCatching { installer.abandonSession(id) }
      throw err
    }
  }

  /** Не встало: уведомлять потом не о чем. */
  fun failed(context: Context) = Prefs.set(context, UPDATING, null)

  /** Kot только что обновился. Если об этом просил человек, Kot у него закрылся на глазах: позвать обратно. */
  fun updated(context: Context) {
    val wanted = Prefs.get(context, UPDATING) ?: return
    Prefs.set(context, UPDATING, null)
    if (wanted == context.packageManager.getPackageInfo(context.packageName, 0).versionName) Notices.updated(context, wanted)
  }
}

/** Чем кончилась установка. Зовёт его только сама система. */
class KotInstalled : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      // Android хочет спросить сам. Окно Kot сейчас на экране: человек только что нажал «Обновить»
      @Suppress("DEPRECATION") val question = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
      context.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      return
    }
    if (status == PackageInstaller.STATUS_SUCCESS) return
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: ""
    Log.w("Kot", "обновление не встало: $status $message")
    Installer.failed(context)
    val reason =
      when (status) {
        PackageInstaller.STATUS_FAILURE_ABORTED -> "aborted"
        PackageInstaller.STATUS_FAILURE_STORAGE -> "storage"
        PackageInstaller.STATUS_FAILURE_INVALID -> "invalid"
        PackageInstaller.STATUS_FAILURE_BLOCKED -> "blocked"
        else -> "other"
      }
    KotEngine.start(context)
    KotEngine.tell("install", JSONObject().put("reason", reason).put("message", message), 9_000L) {}
  }
}
