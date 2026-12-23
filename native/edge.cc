// Рамка окна Kot отдельно от Chromium (Windows, с 0.28.0). Собирает scripts/edge.js (npm run edge) в electron/edge.node.
//
// Пока окно тянут за край, рамку двигает этот модуль, и Chromium о каждом шаге не узнаёт: иначе он на каждый шаг
// заново собирал бы всё окно, а картинка опаздывала бы на такт монитора. Когда двигать, решает electron/edge.js,
// там же рассказано, зачем это всё.
//
// Протяжка целиком:
//   hold  Chromium думает, что окно внутри очень большое, и рисует страницу на такую величину. На деле окно прежнее,
//         лишнее Windows обрезает по рамке
//   move  сдвинуть рамку. Chromium об этом не узнаёт
//   free  Chromium видит настоящее окно и дальше занимается им сам. Рамка встаёт туда, куда её просили в последний раз
//
// Windows всё это время ведёт протяжку как обычно и на каждое движение мыши сама просит новый размер. Эту просьбу
// мы запоминаем (WM_SIZING), а сдвиг отменяем. Если же окно меняет кто-то ещё — человек нажал Esc, край прилип
// к верху экрана, сменился масштаб, — отдаём окно Chromium сразу.
//
// Функции Node-API берутся у запущенной программы по именам: так модулю не нужны ни заголовки, ни библиотеки Node,
// и он подходит к любой версии Electron.
#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <stdint.h>

// По этой строке проверка узнаёт, что модуль собран из этого исходника (scripts/edge.js --check)
#ifndef SOURCE
#define SOURCE "unknown"
#endif
extern "C" __declspec(dllexport) const char kot_edge_source[] = "kot-edge-source:" SOURCE;

typedef struct napi_env__* napi_env;
typedef struct napi_value__* napi_value;
typedef struct napi_callback_info__* napi_callback_info;
typedef napi_value (*napi_callback)(napi_env, napi_callback_info);

#define NODE_API(X)                                                                                     \
  X(napi_create_function, (napi_env, const char*, size_t, napi_callback, void*, napi_value*))           \
  X(napi_set_named_property, (napi_env, napi_value, const char*, napi_value))                           \
  X(napi_get_cb_info, (napi_env, napi_callback_info, size_t*, napi_value*, napi_value*, void**))        \
  X(napi_get_buffer_info, (napi_env, napi_value, void**, size_t*))                                      \
  X(napi_get_value_int32, (napi_env, napi_value, int32_t*))                                             \
  X(napi_create_int32, (napi_env, int32_t, napi_value*))                                                \
  X(napi_get_boolean, (napi_env, bool, napi_value*))                                                    \
  X(napi_create_array, (napi_env, napi_value*))                                                         \
  X(napi_set_element, (napi_env, napi_value, uint32_t, napi_value))
#define DECLARE(name, args) typedef int(*name##_t) args; static name##_t name;
NODE_API(DECLARE)

// Окно у Kot одно, поэтому и состояние одно
static bool blocked = false;  // Windows рамку не двигает: её просьбы отменяем
static bool held = false;     // Chromium думает, что окно большое, и о рамке не узнаёт
static bool growing = false;  // говорим Chromium про большое окно
static bool ours = false;     // рамку сейчас двигаем мы сами
static SIZE large = {0, 0};
static RECT wanted = {0, 0, 0, 0};
// Как окно забрали в последний раз: что велели и о чём перед этим просила Windows. Это для журнала
static int32_t other[9] = {};

static const UINT KEEP = SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER;

// То ли это место и тот ли размер, о которых просили. Что менять не велено, то не сравниваем
static bool same(const WINDOWPOS* to, const RECT& r) {
  const bool place = (to->flags & SWP_NOMOVE) || (to->x == r.left && to->y == r.top);
  const bool size = (to->flags & SWP_NOSIZE) || (to->cx == r.right - r.left && to->cy == r.bottom - r.top);
  return place && size;
}

static LRESULT CALLBACK proc(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam, UINT_PTR id, DWORD_PTR) {
  switch (message) {
    // Просьбу запоминаем дважды: electron/edge.js читает её по дороге, а Electron мог её ещё и поправить
    case WM_SIZING: {
      wanted = *reinterpret_cast<RECT*>(lParam);
      const LRESULT result = DefSubclassProc(hwnd, message, wParam, lParam);
      wanted = *reinterpret_cast<RECT*>(lParam);
      return result;
    }

    case WM_NCCALCSIZE:
      if (wParam && (growing || held)) {
        const LRESULT result = DefWindowProcW(hwnd, message, wParam, lParam);
        if (growing) {
          RECT& client = reinterpret_cast<NCCALCSIZE_PARAMS*>(lParam)->rgrc[0];
          client.right = client.left + large.cx;
          client.bottom = client.top + large.cy;
        }
        return result;
      }
      break;

    case WM_WINDOWPOSCHANGING:
      if (blocked && !growing) {
        WINDOWPOS* to = reinterpret_cast<WINDOWPOS*>(lParam);
        const UINT still = SWP_NOMOVE | SWP_NOSIZE;
        if ((to->flags & still) == still && !(to->flags & (SWP_SHOWWINDOW | SWP_HIDEWINDOW | SWP_FRAMECHANGED))) break;
        if (same(to, wanted) && !(to->flags & (SWP_SHOWWINDOW | SWP_HIDEWINDOW))) {
          to->flags |= still;
        } else {
          const int32_t values[] = {static_cast<int32_t>(to->flags), to->x, to->y, to->cx, to->cy, wanted.left, wanted.top, wanted.right - wanted.left, wanted.bottom - wanted.top};
          CopyMemory(other, values, sizeof(other));
          blocked = false;
          held = false;
        }
      }
      break;

    case WM_WINDOWPOSCHANGED:
      if (ours) return 0;
      break;

    // Перерисовывать под рамкой нечего: страница уже нарисована на всю большую величину
    case WM_ERASEBKGND:
      if (held) return 1;
      break;
    case WM_PAINT:
      if (held) {
        ValidateRect(hwnd, nullptr);
        return 0;
      }
      break;

    case WM_NCDESTROY:
      blocked = held = false;
      RemoveWindowSubclass(hwnd, proc, id);
      break;
  }
  return DefSubclassProc(hwnd, message, wParam, lParam);
}

// Сдвинуть рамку так, чтобы Chromium этого не заметил
static void slide(HWND hwnd, int x, int y, int width, int height) {
  ours = true;
  SetWindowPos(hwnd, nullptr, x, y, width, height, SWP_NOSENDCHANGING | KEEP);
  ours = false;
}

// Показать Chromium большое окно и тут же вернуть Windows настоящее. Между этими двумя шагами у рамки пропадают
// невидимые поля справа и снизу, и Kot на миг стал бы больше. Поэтому сперва ждём, пока Windows соберёт экран: до
// следующей сборки целый такт монитора, а весь переход занимает меньше половины
static void hold(HWND hwnd, int width, int height) {
  const UINT flags = SWP_NOMOVE | SWP_NOSIZE | SWP_FRAMECHANGED | SWP_NOSENDCHANGING | KEEP;
  large = {width, height};
  DwmFlush();
  growing = true;
  SetWindowPos(hwnd, nullptr, 0, 0, 0, 0, flags);
  growing = false;
  held = true;
  ours = true;
  SetWindowPos(hwnd, nullptr, 0, 0, 0, 0, flags);
  ours = false;
}

static void release(HWND hwnd) {
  // Последнюю просьбу Windows мы могли отменить и сами не исполнить: край отпустили раньше, чем страница успела
  const bool owed = blocked;
  const int width = wanted.right - wanted.left, height = wanted.bottom - wanted.top;
  blocked = false;
  if (!held) {
    if (owed) SetWindowPos(hwnd, nullptr, wanted.left, wanted.top, width, height, KEEP);
    return;
  }
  if (owed) slide(hwnd, wanted.left, wanted.top, width, height);
  held = false;
  SetWindowPos(hwnd, nullptr, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_FRAMECHANGED | KEEP);
  // Размер Chromium теперь прочёл сам, а о новом месте окна ему говорят отдельно
  POINT corner = {0, 0};
  ClientToScreen(hwnd, &corner);
  SendMessageW(hwnd, WM_MOVE, 0, MAKELPARAM(corner.x, corner.y));
}

// ------------------------------------------------------------------ для electron/edge.js

// Первый аргумент каждой функции — окно: то, что отдаёт win.getNativeWindowHandle()
struct Call {
  napi_env env;
  napi_value args[5] = {};
  HWND hwnd = nullptr;
  Call(napi_env env, napi_callback_info info) : env(env) {
    size_t count = 5;
    napi_get_cb_info(env, info, &count, args, nullptr, nullptr);
    void* data = nullptr;
    size_t size = 0;
    if (count > 0 && napi_get_buffer_info(env, args[0], &data, &size) == 0 && size >= sizeof(HWND)) hwnd = *static_cast<HWND*>(data);
  }
  int number(int i) const {
    int32_t value = 0;
    napi_get_value_int32(env, args[i], &value);
    return value;
  }
  napi_value yes(bool value) const {
    napi_value result = nullptr;
    napi_get_boolean(env, value, &result);
    return result;
  }
  napi_value list(const int32_t* values, uint32_t count) const {
    napi_value result = nullptr;
    napi_create_array(env, &result);
    for (uint32_t i = 0; i < count; i++) {
      napi_value value = nullptr;
      napi_create_int32(env, values[i], &value);
      napi_set_element(env, result, i, value);
    }
    return result;
  }
  // [x, y, ширина, высота]
  napi_value rect(const RECT& r) const {
    const int32_t values[] = {r.left, r.top, r.right - r.left, r.bottom - r.top};
    return list(values, 4);
  }
};

static napi_value Attach(napi_env env, napi_callback_info info) {
  const Call call(env, info);
  return call.yes(call.hwnd != nullptr && SetWindowSubclass(call.hwnd, proc, 1, 0));
}
// С этого мгновения рамка ждёт нас. Кроме одного случая: в настройках Windows выключено «Отображать содержимое окна
// при его перетаскивании». Тогда человек тянет один контур, и мешать этому незачем
static napi_value Block(napi_env env, napi_callback_info info) {
  BOOL full = TRUE;
  SystemParametersInfoW(SPI_GETDRAGFULLWINDOWS, 0, &full, 0);
  blocked = full != FALSE;
  return Call(env, info).yes(blocked);
}
static napi_value Hold(napi_env env, napi_callback_info info) {
  const Call call(env, info);
  if (blocked) hold(call.hwnd, call.number(1), call.number(2));
  return call.yes(held);
}
// Отвечает, у нас ли ещё окно: его могли забрать
static napi_value Move(napi_env env, napi_callback_info info) {
  const Call call(env, info);
  if (held) slide(call.hwnd, call.number(1), call.number(2), call.number(3), call.number(4));
  return call.yes(held);
}
static napi_value Free(napi_env env, napi_callback_info info) {
  const Call call(env, info);
  release(call.hwnd);
  return nullptr;
}
static napi_value Blocked(napi_env env, napi_callback_info info) {
  return Call(env, info).yes(blocked);
}
// Тянут ли окно прямо сейчас, по мнению самой Windows
static napi_value Dragging(napi_env env, napi_callback_info info) {
  const Call call(env, info);
  GUITHREADINFO thread = {sizeof(thread)};
  GetGUIThreadInfo(GetWindowThreadProcessId(call.hwnd, nullptr), &thread);
  return call.yes((thread.flags & GUI_INMOVESIZE) != 0);
}
// [флаги, x, y, ширина, высота; о чём просили: x, y, ширина, высота]
static napi_value Other(napi_env env, napi_callback_info info) {
  return Call(env, info).list(other, 9);
}
static napi_value Wanted(napi_env env, napi_callback_info info) {
  return Call(env, info).rect(wanted);
}
static napi_value Outer(napi_env env, napi_callback_info info) {
  const Call call(env, info);
  RECT r = {0, 0, 0, 0};
  GetWindowRect(call.hwnd, &r);
  return call.rect(r);
}
static napi_value Inner(napi_env env, napi_callback_info info) {
  const Call call(env, info);
  RECT r = {0, 0, 0, 0};
  GetClientRect(call.hwnd, &r);
  return call.rect(r);
}

extern "C" __declspec(dllexport) napi_value napi_register_module_v1(napi_env env, napi_value exports) {
  const HMODULE host = GetModuleHandleW(nullptr);
#define LOAD(name, args)                                            \
  name = reinterpret_cast<name##_t>(GetProcAddress(host, #name)); \
  if (name == nullptr) return exports;
  NODE_API(LOAD)
  const struct {
    const char* name;
    napi_callback run;
  } all[] = {{"attach", Attach}, {"block", Block}, {"hold", Hold}, {"move", Move}, {"free", Free}, {"blocked", Blocked}, {"dragging", Dragging}, {"other", Other}, {"wanted", Wanted}, {"outer", Outer}, {"inner", Inner}};
  for (const auto& one : all) {
    napi_value fn = nullptr;
    napi_create_function(env, one.name, static_cast<size_t>(-1), one.run, nullptr, &fn);
    napi_set_named_property(env, exports, one.name, fn);
  }
  return exports;
}
