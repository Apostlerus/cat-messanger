import android.app.UiAutomation;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import java.util.Arrays;

/**
 * Пальцы на экране эмулятора: adb shell input ведёт только один и в конце бросает его на ходу. Нужны
 * scripts/androidphotos.js; собирает их scripts/androidtest.js (tools).
 *
 *   Fingers drag мс x1 y1 X1 Y1 [x2 y2 X2 Y2]   одним или двумя: от первой точки ко второй, постоять и отпустить
 *   Fingers twice x y                           нажать дважды подряд; печатает, сколько мс прошло от первого касания до
 *                                               второго: занятый эмулятор бывает медленнее, чем нужно Android
 */
public class Fingers {
  /** Между событиями, мс. */
  private static final int STEP = 12;

  public static void main(String[] args) throws Exception {
    float[] at = new float[args.length - 1];
    for (int i = 1; i < args.length; i++) at[i - 1] = Float.parseFloat(args[i]);
    ScreenDump.connected(automation -> {
      // Программа только что запустилась, и первые мгновения заняты ею самой
      SystemClock.sleep(250);
      if (args[0].equals("drag")) {
        drag(automation, (int) at[0] / STEP, 12, Arrays.copyOfRange(at, 1, at.length));
        return;
      }
      float[] still = new float[] {at[0], at[1], at[0], at[1]};
      long first = SystemClock.uptimeMillis();
      drag(automation, 1, 0, still);
      SystemClock.sleep(60);
      long second = SystemClock.uptimeMillis();
      drag(automation, 1, 0, still);
      System.out.println(second - first);
    });
  }

  /** ways — по четыре числа на палец: откуда и куда. rest — сколько шагов постоять в конце: иначе то, что вели, полетит дальше само. */
  private static void drag(UiAutomation automation, int steps, int rest, float[] ways) {
    int count = ways.length / 4;
    long down = SystemClock.uptimeMillis();
    for (int i = 0; i < count; i++) send(automation, down, i == 0 ? MotionEvent.ACTION_DOWN : other(MotionEvent.ACTION_POINTER_DOWN, i), i + 1, ways, 0);
    for (int i = 1; i <= steps + rest; i++) {
      SystemClock.sleep(STEP);
      send(automation, down, MotionEvent.ACTION_MOVE, count, ways, Math.min(1f, (float) i / steps));
    }
    for (int i = count - 1; i >= 0; i--) send(automation, down, i == 0 ? MotionEvent.ACTION_UP : other(MotionEvent.ACTION_POINTER_UP, i), i + 1, ways, 1);
  }

  private static int other(int action, int finger) {
    return action | finger << MotionEvent.ACTION_POINTER_INDEX_SHIFT;
  }

  private static void send(UiAutomation automation, long down, int action, int count, float[] ways, float part) {
    MotionEvent.PointerProperties[] fingers = new MotionEvent.PointerProperties[count];
    MotionEvent.PointerCoords[] places = new MotionEvent.PointerCoords[count];
    for (int i = 0; i < count; i++) {
      fingers[i] = new MotionEvent.PointerProperties();
      fingers[i].id = i;
      fingers[i].toolType = MotionEvent.TOOL_TYPE_FINGER;
      places[i] = new MotionEvent.PointerCoords();
      places[i].x = ways[i * 4] + (ways[i * 4 + 2] - ways[i * 4]) * part;
      places[i].y = ways[i * 4 + 1] + (ways[i * 4 + 3] - ways[i * 4 + 1]) * part;
      places[i].pressure = 1;
      places[i].size = 1;
    }
    MotionEvent event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, count, fingers, places, 0, 0, 1, 1, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0);
    if (!automation.injectInputEvent(event, true)) throw new IllegalStateException("Android не принял касание");
    event.recycle();
  }
}
