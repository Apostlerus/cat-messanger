import android.app.UiAutomation;
import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.PrintStream;

/**
 * Что сейчас на экране эмулятора, тем же XML, что и uiautomator dump, но сразу: тот ждёт секунду полной тишины,
 * а на экране звонка идут часы, в новогоднем чате — снег. Нужен scripts/androidtest.js, частям 22 и 25, а на Android 10
 * ещё и там, где телефон лежит на правом боку: uiautomator отрезает у такого экрана правый край. Собирает его она же
 * (tools).
 */
public class ScreenDump {
  public static void main(String[] args) throws Exception {
    connected(automation -> {
      AccessibilityNodeInfo root = null;
      for (int i = 0; i < 20 && root == null; i++) {
        root = automation.getRootInActiveWindow();
        if (root == null) Thread.sleep(100);
      }
      StringBuilder out = new StringBuilder();
      if (root != null) write(root, out);
      new PrintStream(System.out, true, "UTF-8").println(out);
    });
  }

  interface Work {
    void run(UiAutomation automation) throws Exception;
  }

  /**
   * Подключиться к системе, сделать дело и закончить программу. Запускают её через app_process, поэтому внутренние классы
   * Android ей доступны: соединение берётся из самого uiautomator.
   */
  static void connected(Work work) throws Exception {
    Class<?> kind = Class.forName("com.android.uiautomator.core.UiAutomationShellWrapper");
    Object wrapper = kind.getConstructor().newInstance();
    kind.getMethod("connect").invoke(wrapper);
    try {
      kind.getMethod("setCompressedLayoutHierarchy", boolean.class).invoke(wrapper, false);
      java.lang.reflect.Field field = kind.getDeclaredField("mUiAutomation");
      field.setAccessible(true);
      work.run((UiAutomation) field.get(wrapper));
    } finally {
      kind.getMethod("disconnect").invoke(wrapper);
    }
    System.exit(0);
  }

  private static void write(AccessibilityNodeInfo node, StringBuilder out) {
    if (!node.isVisibleToUser()) return;
    Rect box = new Rect();
    node.getBoundsInScreen(box);
    out.append("<node resource-id=\"").append(safe(node.getViewIdResourceName()));
    out.append("\" text=\"").append(safe(node.getText()));
    out.append("\" content-desc=\"").append(safe(node.getContentDescription()));
    out.append("\" enabled=\"").append(node.isEnabled());
    out.append("\" checked=\"").append(node.isChecked());
    out.append("\" bounds=\"").append(box.toShortString()).append("\">");
    for (int i = 0; i < node.getChildCount(); i++) {
      AccessibilityNodeInfo child = node.getChild(i);
      if (child != null) write(child, out);
    }
    out.append("</node>");
  }

  private static String safe(CharSequence text) {
    if (text == null) return "";
    return text.toString().replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "&#10;");
  }
}
