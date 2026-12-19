package kot.core

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Шифрует секрет личности ключом из Android Keystore. Ключ лежит в защищённой части телефона, достать его нельзя
 * даже самому Kot. С удалением приложения он пропадает, и прочесть файл секрета больше некому.
 */
internal object Vault {
  // Имя ключа менять нельзя: под новым именем прежний секрет не откроется
  private const val NAME = "kot.identity"
  private const val CIPHER = "AES/GCM/NoPadding"
  private const val IV = 12

  private fun key(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(NAME, null) as? SecretKey)?.let { return it }
    val spec =
      KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(spec)
      generateKey()
    }
  }

  @Synchronized
  fun seal(text: String): String {
    val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.ENCRYPT_MODE, key()) }
    return Base64.encodeToString(cipher.iv + cipher.doFinal(text.toByteArray()), Base64.NO_WRAP)
  }

  @Synchronized
  fun open(data: String): String {
    val bytes = Base64.decode(data, Base64.NO_WRAP)
    val cipher =
      Cipher.getInstance(CIPHER).apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, IV)) }
    return String(cipher.doFinal(bytes, IV, bytes.size - IV))
  }
}
