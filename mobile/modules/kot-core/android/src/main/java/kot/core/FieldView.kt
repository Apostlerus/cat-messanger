package kot.core

import android.content.Context
import android.graphics.Canvas
import android.os.SystemClock
import android.text.Editable
import android.text.Spanned
import android.text.TextWatcher
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import androidx.appcompat.widget.AppCompatEditText
import androidx.core.view.ContentInfoCompat
import androidx.core.view.ViewCompat
import com.facebook.react.bridge.WritableNativeMap
import com.facebook.react.views.textinput.ReactEditText
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.concurrent.thread
import kotlin.math.max
import kotlin.math.min

/**
 * Поле ввода с картинками. Внутри лежит обычное поле React Native, а здесь — то, чего оно не умеет: эмодзи и коды вроде
 * «:)» стоят в нём картинками, как в поле на компьютере, выбранное в панели встаёт к курсору, картинки в него вставляют
 * из буфера обмена и прямо с клавиатуры, и клавиатура прячется, не забирая у поля курсор.
 *
 * Текст поля от картинок не меняется: в нём те же знаки, картинка — только вид (EmojiSpan).
 */
internal class FieldView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  /** Вставлены картинки: { given } — ярлыки текстом JSON, как из Picked.offer. */
  private val onPictures by EventDispatcher<Map<String, Any>>()
  private val onFail by EventDispatcher<Map<String, Any>>()
  /** Поле построено: { text } — что в нём. До этого просить его о чём-то рано: просьба пропала бы. */
  private val onReady by EventDispatcher<Map<String, Any>>()
  private var edit: EditText? = null
  /** Только для проверки: столько мс текст поставить нельзя, как на телефоне, который ещё строит экран. Обычно 0. */
  private val deaf = Testing.options(context)?.optLong("deafField") ?: 0
  private val born = SystemClock.uptimeMillis()
  /** От кода стёрли кусок: остаток [начало, конец) уходит следом, картинка стирается целиком. */
  private var rest: Pair<Int, Int>? = null

  private val watcher = object : TextWatcher {
    override fun beforeTextChanged(text: CharSequence, start: Int, count: Int, after: Int) {
      rest = null
      if (after > 0 || count == 0 || text !is Spanned) return
      val end = start + count
      for (span in text.getSpans(start, end, EmojiSpan::class.java)) {
        val from = text.getSpanStart(span)
        val to = text.getSpanEnd(span)
        // Задето, а не просто стоит рядом
        if (from >= end || to <= start || (from >= start && to <= end)) continue
        rest = min(from, start) to start + max(0, to - end)
      }
    }

    // Здесь, а не после: сразу за этим React Native снимает с поля копию, по которой меряет его высоту
    override fun onTextChanged(text: CharSequence, start: Int, before: Int, count: Int) {
      if (text is Editable) mark(text)
    }

    override fun afterTextChanged(text: Editable) {
      val (from, to) = rest ?: return
      rest = null
      if (from < to && to <= text.length) text.delete(from, to)
    }
  }

  // Место поля считает React Native. ExpoView же растёт из LinearLayout, и тот при каждом своём сдвиге ужимал бы поле до
  // ширины текста
  override fun onMeasure(width: Int, height: Int) = setMeasuredDimension(MeasureSpec.getSize(width), MeasureSpec.getSize(height))
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun onViewAdded(child: View) {
    super.onViewAdded(child)
    if (child !is EditText) return
    edit = child
    // Недостающие эмодзи подменила бы своими картинками библиотека Android
    if (child is AppCompatEditText) child.isEmojiCompatEnabled = false
    child.addTextChangedListener(watcher)
    child.setOnScrollChangeListener { _, _, _, _, _ -> invalidate() }
    ViewCompat.setOnReceiveContentListener(child, arrayOf("image/*")) { _, content -> receive(content) }
    // Текст, с которым поле появилось, React Native ставит мимо наблюдателей
    child.post {
      if (mark(child.text)) measureAgain()
      postDelayed({ onReady(mapOf("text" to child.text.toString())) }, deaf)
    }
  }

  /**
   * В поле что-то вставили, перетащили или выбрали на клавиатуре. Картинки забираем, остальное поле примет само: так на
   * месте картинки не окажется её адрес, content://…
   */
  private fun receive(content: ContentInfoCompat): ContentInfoCompat? {
    if (!content.clip.description.hasMimeType("image/*")) return content
    val (pictures, others) = content.partition { it.uri != null }.let { it.first to it.second }
    val uris = pictures?.clip?.let { clip -> List(clip.itemCount) { clip.getItemAt(it).uri } } ?: return content
    thread {
      val given = runCatching { Picked.pasted(context, uris).toString() }
      post { given.onSuccess { onPictures(mapOf("given" to it)) }.onFailure { onFail(mapOf("text" to (it.message ?: it.toString()))) } }
    }
    return others
  }

  /** Расставить картинки: новым кодам дать, у того, что перестало быть кодом, забрать («xD» дописали до «xDocument»). */
  private fun mark(text: Editable): Boolean {
    val want = EmojiRules.find(text).toMutableSet()
    var changed = false
    for (span in text.getSpans(0, text.length, EmojiSpan::class.java)) {
      if (want.remove(EmojiRules.Found(text.getSpanStart(span), text.getSpanEnd(span), span.name))) continue
      text.removeSpan(span)
      changed = true
    }
    for (one in want) {
      text.setSpan(EmojiSpan(one.name, field = true), one.start, one.end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
      changed = true
    }
    invalidate()
    return changed
  }

  /** Высоту поля React Native считает по своей копии текста: в ней теперь есть картинки. */
  private fun measureAgain() {
    val field = edit as? ReactEditText ?: return
    field.stateWrapper?.updateState(WritableNativeMap().apply { putInt("opaqueCacheId", field.id) })
  }

  fun moving(): List<EmojiSpan> = edit?.text?.let { text -> text.getSpans(0, text.length, EmojiSpan::class.java).filter { it.moves } }.orEmpty()

  /** Подвижные колобки поверх поля, на своих местах в строках. */
  override fun dispatchDraw(canvas: Canvas) {
    super.dispatchDraw(canvas)
    val field = edit ?: return
    val lines = field.layout ?: return
    val spans = moving()
    if (spans.isEmpty()) return
    canvas.save()
    // У прокрученного поля строки уходят под отступы: туда не залезаем
    val above = if (field.scrollY > 0) field.extendedPaddingTop else 0
    val below = if (field.canScrollVertically(1)) field.extendedPaddingBottom else 0
    canvas.clipRect(field.left, field.top + above, field.right, field.bottom - below)
    canvas.translate((field.left + field.totalPaddingLeft - field.scrollX).toFloat(), (field.top + field.totalPaddingTop - field.scrollY).toFloat())
    for (span in spans) {
      val at = field.text.getSpanStart(span)
      if (at < 0 || at > lines.text.length) continue
      span.paint(canvas, lines.getPrimaryHorizontal(at), lines.getLineBaseline(lines.getLineForOffset(at)), field.textSize)
    }
    canvas.restore()
    EmojiStage.follow(this)
  }

  /** Поставить весь текст: сообщение взяли править, отправленное ушло. Курсор — в конец. */
  fun setText(text: String) {
    val field = edit ?: return
    if (field.text.toString() == text || SystemClock.uptimeMillis() - born < deaf) return
    field.setText(text)
    field.setSelection(field.text.length)
  }

  /** Вставить туда, где курсор. apart — отделить пробелами: код «:)» узнаётся, только когда стоит отдельно. */
  fun insert(piece: String, apart: Boolean) {
    val field = edit ?: return
    val text = field.text
    val (from, to) = if (field.selectionStart < 0) text.length to text.length else min(field.selectionStart, field.selectionEnd) to max(field.selectionStart, field.selectionEnd)
    val before = if (!apart || from == 0 || text[from - 1].isWhitespace()) "" else " "
    val after = if (!apart || (to < text.length && text[to].isWhitespace())) "" else " "
    replace(from, to, before + piece + after)
  }

  fun replace(from: Int, to: Int, piece: String) {
    val field = edit ?: return
    val text = field.text
    if (from < 0 || from > to || to > text.length) return
    // Клавиатура ещё держит последнее слово за собой и переписала бы его поверх вставленного
    val held = BaseInputConnection.getComposingSpanStart(text) >= 0
    if (held) BaseInputConnection.removeComposingSpans(text)
    text.replace(from, to, piece)
    field.setSelection(min(from + piece.length, text.length))
    if (held) keyboard().restartInput(field)
  }

  /** Стереть перед курсором знак, эмодзи или код целиком — вместе с пробелом, который отделяет его от следующего слова. */
  fun erase() {
    val field = edit ?: return
    val text = field.text
    if (field.selectionStart < 0) field.setSelection(text.length)
    val at = field.selectionStart
    if (at == field.selectionEnd && at > 0 && text[at - 1] == ' ') {
      val code = text.getSpans(at - 1, at - 1, EmojiSpan::class.java).firstOrNull { it.code && text.getSpanEnd(it) == at - 1 }
      if (code != null) field.setSelection(text.getSpanStart(code), at)
    }
    field.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DEL))
    field.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DEL))
  }

  private fun keyboard() = context.getSystemService(InputMethodManager::class.java)

  /** Клавиатуру — вниз, курсор остаётся в поле. */
  fun hideKeyboard() {
    keyboard().hideSoftInputFromWindow(windowToken, 0)
  }

  fun showKeyboard() {
    val field = edit ?: return
    field.requestFocus()
    keyboard().showSoftInput(field, 0)
  }
}
