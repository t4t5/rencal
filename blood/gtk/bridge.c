// GTK owns the widget tree. The Blood loop drains actions between GTK
// iterations, so callbacks never re-enter the application during a mutation.
#include <gtk/gtk.h>
#include <stdint.h>
#include <stdbool.h>
#include <math.h>

#define STR(s) const char *s, size_t s##_len
#define COPY(s) g_autofree char *s = g_strndup(raw_##s, raw_##s##_len)
static GHashTable *widgets;
static GtkWindow *main_window;
static GQueue queue = G_QUEUE_INIT;
static GtkCssProvider *css;
static GtkApplication *app;
static GPtrArray *monitors;

static GtkWidget *find(const char *id) { return g_hash_table_lookup(widgets, id); }
static void forget(gpointer key, GObject *obj) {
    if ((void *)find(key) == (void *)obj)
        g_hash_table_remove(widgets, key);
    g_free(key);
}
static void remember(GtkWidget *w, const char *id) {
    if (!*id)
        return;
    g_hash_table_insert(widgets, g_strdup(id), w);
    g_object_weak_ref(G_OBJECT(w), forget, g_strdup(id));
}
static void emit(const char *s) {
    if (s && *s)
        g_queue_push_tail(&queue, g_strdup(s));
}
static void action(GtkWidget *w, gpointer data) { emit(data); }
static gboolean tick(gpointer unused) {
    emit("tick");
    return G_SOURCE_CONTINUE;
}
static gboolean closing(GtkWindow *window, gpointer data) {
    emit(data);
    return TRUE;
}
static gboolean key(GtkEventControllerKey *ctl, guint keyval, guint code, GdkModifierType mods,
                    gpointer data) {
    GtkWindow *win = GTK_WINDOW(gtk_event_controller_get_widget(GTK_EVENT_CONTROLLER(ctl)));
    GtkWidget *focus = gtk_window_get_focus(win);
    const char *name = gdk_keyval_name(keyval);
    if (!name)
        return FALSE;
    if (focus && gtk_widget_get_ancestor(focus, GTK_TYPE_POPOVER))
        return FALSE;
    if (keyval == GDK_KEY_Escape) {
        emit("Escape");
        return TRUE;
    }
    if (mods & (GDK_ALT_MASK | GDK_SUPER_MASK)) return FALSE;
    if (mods & GDK_CONTROL_MASK) {
        g_autofree char *s = g_strconcat("ctrl+", name, NULL);
        emit(s);
        return FALSE;
    }
    GtkWidget *entry = focus ? gtk_widget_get_ancestor(focus, GTK_TYPE_ENTRY) : NULL;
    if (entry && g_object_get_data(G_OBJECT(entry), "filter") &&
        (keyval == GDK_KEY_Up || keyval == GDK_KEY_Down)) {
        emit(keyval == GDK_KEY_Down ? "result+" : "result-");
        return TRUE;
    }
    if (win != main_window || (focus && (GTK_IS_EDITABLE(focus) || GTK_IS_TEXT_VIEW(focus))))
        return FALSE;
    if (keyval == GDK_KEY_Tab || keyval == GDK_KEY_ISO_Left_Tab || keyval == GDK_KEY_space ||
        (keyval == GDK_KEY_Return && GTK_IS_BUTTON(focus)))
        return FALSE;
    emit(name);
    return TRUE;
}

int bg_init(STR(raw_id)) {
    COPY(id);
    g_set_prgname(id);
    if (!gtk_init_check())
        return 0;
    app = gtk_application_new(id, G_APPLICATION_NON_UNIQUE);
    if (!g_application_register(G_APPLICATION(app), NULL, NULL))
        return 0;
    widgets = g_hash_table_new_full(g_str_hash, g_str_equal, g_free, NULL);
    monitors = g_ptr_array_new_with_free_func(g_object_unref);
    css = gtk_css_provider_new();
    gtk_style_context_add_provider_for_display(gdk_display_get_default(), GTK_STYLE_PROVIDER(css),
                                               GTK_STYLE_PROVIDER_PRIORITY_APPLICATION);
    g_timeout_add_seconds(10, tick, NULL);
    return 1;
}
void bg_css(STR(raw_style)) {
    COPY(style);
    gtk_css_provider_load_from_string(css, style);
}
void bg_window(STR(raw_id), STR(raw_title), int64_t width, int64_t height) {
    COPY(id);
    COPY(title);
    GtkWidget *w = gtk_application_window_new(app);
    remember(w, id);
    gtk_window_set_title(GTK_WINDOW(w), title);
    gtk_window_set_icon_name(GTK_WINDOW(w), g_application_get_application_id(G_APPLICATION(app)));
    gtk_window_set_default_size(GTK_WINDOW(w), width, height);
    if (main_window) {
        gtk_window_set_transient_for(GTK_WINDOW(w), main_window);
        gtk_window_set_modal(GTK_WINDOW(w), TRUE);
    } else
        main_window = GTK_WINDOW(w);
    GtkEventController *ctl = gtk_event_controller_key_new();
    gtk_event_controller_set_propagation_phase(ctl, GTK_PHASE_CAPTURE);
    g_signal_connect(ctl, "key-pressed", G_CALLBACK(key), NULL);
    gtk_widget_add_controller(w, ctl);
    g_signal_connect(w, "close-request", G_CALLBACK(closing),
                     GTK_WINDOW(w) == main_window ? "quit" : "Escape");
}
void bg_show(STR(raw_id)) {
    COPY(id);
    gtk_window_present(GTK_WINDOW(find(id)));
}
void bg_close(STR(raw_id)) {
    COPY(id);
    if (find(id))
        gtk_window_destroy(GTK_WINDOW(find(id)));
}

typedef struct {
    int x, y, w, h;
    char *name, *tip;
} Hit;
typedef struct {
    GtkWidget *area;
    cairo_surface_t *surface;
    cairo_t *cr;
    PangoLayout *layout;
    GArray *hits;
    int hovered, presses;
    double x, y, dx, dy;
    bool dragging;
} Canvas;
static Canvas *current;
static void free_hit(gpointer p) {
    Hit *r = p;
    g_free(r->name);
    g_free(r->tip);
}
static void free_canvas(gpointer data) {
    Canvas *c = data;
    g_array_unref(c->hits);
    if (c->surface)
        cairo_surface_destroy(c->surface);
    g_free(c);
}
static int pick(Canvas *c, double x, double y, bool base) {
    for (int i = 0; i < (int)c->hits->len; i++) {
        int j = base ? i : (int)c->hits->len - 1 - i;
        Hit *r = &g_array_index(c->hits, Hit, j);
        if (x >= r->x && x < r->x + r->w && y >= r->y && y < r->y + r->h)
            return j;
    }
    return -1;
}
static void draw(GtkDrawingArea *area, cairo_t *cr, int w, int h, gpointer data) {
    Canvas *c = data;
    if (c->surface) {
        cairo_set_source_surface(cr, c->surface, 0, 0);
        cairo_paint(cr);
    }
    if (c->hovered >= 0) {
        Hit *r = &g_array_index(c->hits, Hit, c->hovered);
        cairo_set_source_rgba(cr, .5, .5, .5, .16);
        cairo_rectangle(cr, r->x, r->y, r->w, r->h);
        cairo_fill(cr);
    }
    if (c->dragging) {
        cairo_set_source_rgba(cr, .25, .55, 1, .35);
        cairo_rectangle(cr, c->x, c->y, c->dx, c->dy);
        cairo_fill(cr);
    }
}
static void resize(GtkDrawingArea *area, int w, int h, gpointer data) {
    if (g_strcmp0(g_queue_peek_tail(&queue), "resize"))
        emit("resize");
}
static void motion(GtkEventControllerMotion *ctl, double x, double y, gpointer data) {
    Canvas *c = data;
    int i = pick(c, x, y, false);
    if (i == c->hovered)
        return;
    c->hovered = i;
    const char *tip = i < 0 ? NULL : g_array_index(c->hits, Hit, i).tip;
    gtk_widget_set_tooltip_text(c->area, tip && *tip ? tip : NULL);
    gtk_widget_set_cursor_from_name(c->area, i < 0 ? "default" : "pointer");
    gtk_widget_queue_draw(c->area);
}
static void leave(GtkEventControllerMotion *ctl, gpointer data) { motion(ctl, -1, -1, data); }
static void press(GtkGestureClick *g, int count, double x, double y, gpointer data) {
    Canvas *c = data;
    gtk_widget_grab_focus(c->area);
    c->presses = count;
}
static void start(GtkGestureDrag *g, double x, double y, gpointer data) {
    Canvas *c = data;
    c->x = x;
    c->y = y;
}
static void drag(GtkGestureDrag *g, double dx, double dy, gpointer data) {
    Canvas *c = data;
    c->dx = dx;
    c->dy = dy;
    c->dragging = fabs(dx) > 5 || fabs(dy) > 5;
    gtk_widget_queue_draw(c->area);
}
static void release(GtkGestureDrag *g, double dx, double dy, gpointer data) {
    Canvas *c = data;
    int i = pick(c, c->x, c->y, false);
    int j = pick(c, c->x + dx, c->y + dy, true);
    if (i >= 0) {
        const char *name = g_array_index(c->hits, Hit, i).name;
        if (c->dragging && j >= 0) {
            int k = pick(c, c->x, c->y, true);
            g_autofree char *s = g_strjoin(" ", "drag", name, g_array_index(c->hits, Hit, k).name,
                                           g_array_index(c->hits, Hit, j).name, NULL);
            emit(s);
        } else if (!c->dragging) {
            g_autofree char *s = g_strconcat(c->presses == 2 ? "double " : "", name, NULL);
            emit(s);
        }
    }
    c->dragging = false;
    gtk_widget_queue_draw(c->area);
}
static gboolean wheel(GtkEventControllerScroll *ctl, double dx, double dy, gpointer data) {
    if (gtk_widget_get_height(gtk_event_controller_get_widget(GTK_EVENT_CONTROLLER(ctl))) >
        gtk_widget_get_height(
            gtk_widget_get_parent(gtk_event_controller_get_widget(GTK_EVENT_CONTROLLER(ctl)))))
        return FALSE;
    if (dy)
        emit(dy > 0 ? "wheel+" : "wheel-");
    return TRUE;
}
static GtkWidget *canvas(bool paging) {
    GtkWidget *w = gtk_drawing_area_new();
    Canvas *c = g_new0(Canvas, 1);
    c->area = w;
    c->hovered = -1;
    c->hits = g_array_new(FALSE, FALSE, sizeof(Hit));
    g_array_set_clear_func(c->hits, free_hit);
    g_object_set_data_full(G_OBJECT(w), "canvas", c, free_canvas);
    gtk_widget_set_focusable(w, TRUE);
    gtk_drawing_area_set_draw_func(GTK_DRAWING_AREA(w), draw, c, NULL);
    g_signal_connect(w, "resize", G_CALLBACK(resize), c);
    GtkEventController *m = gtk_event_controller_motion_new();
    g_signal_connect(m, "motion", G_CALLBACK(motion), c);
    g_signal_connect(m, "leave", G_CALLBACK(leave), c);
    gtk_widget_add_controller(w, m);
    GtkGesture *click = gtk_gesture_click_new(), *d = gtk_gesture_drag_new();
    g_signal_connect(click, "pressed", G_CALLBACK(press), c);
    g_signal_connect(d, "drag-begin", G_CALLBACK(start), c);
    g_signal_connect(d, "drag-update", G_CALLBACK(drag), c);
    g_signal_connect(d, "drag-end", G_CALLBACK(release), c);
    gtk_widget_add_controller(w, GTK_EVENT_CONTROLLER(click));
    gtk_widget_add_controller(w, GTK_EVENT_CONTROLLER(d));
    gtk_gesture_group(click, d);
    if (paging) {
        GtkEventController *sc = gtk_event_controller_scroll_new(GTK_EVENT_CONTROLLER_SCROLL_VERTICAL |
                                                                 GTK_EVENT_CONTROLLER_SCROLL_DISCRETE);
        g_signal_connect(sc, "scroll", G_CALLBACK(wheel), NULL);
        gtk_widget_add_controller(w, sc);
    }
    return w;
}

static void choose_date(GtkCalendar *calendar, gpointer data) {
    GtkWidget *entry = data;
    GDateTime *date = gtk_calendar_get_date(calendar);
    g_autofree char *s = g_date_time_format(date, "%Y-%m-%d");
    gtk_editable_set_text(GTK_EDITABLE(entry), s);
    g_date_time_unref(date);
    gtk_popover_popdown(GTK_POPOVER(gtk_widget_get_ancestor(GTK_WIDGET(calendar), GTK_TYPE_POPOVER)));
}
static void popup_date(GtkEntry *entry, GtkEntryIconPosition icon, gpointer data) {
    GtkWidget *pop = gtk_popover_new();
    GtkWidget *calendar = gtk_calendar_new();
    int year, month, day;
    if (sscanf(gtk_editable_get_text(GTK_EDITABLE(entry)), "%4d-%2d-%2d", &year, &month, &day) == 3) {
        GDateTime *date = g_date_time_new_local(year, month, day, 12, 0, 0);
        if (date) {
#if GTK_CHECK_VERSION(4, 20, 0)
            gtk_calendar_set_date(GTK_CALENDAR(calendar), date);
#else
            gtk_calendar_select_day(GTK_CALENDAR(calendar), date);
#endif
            g_date_time_unref(date);
        }
    }
    gtk_popover_set_child(GTK_POPOVER(pop), calendar);
    gtk_widget_set_parent(pop, GTK_WIDGET(entry));
    g_signal_connect(calendar, "day-selected", G_CALLBACK(choose_date), entry);
    g_signal_connect_swapped(pop, "closed", G_CALLBACK(gtk_widget_unparent), pop);
    gtk_popover_popup(GTK_POPOVER(pop));
}

void bg_add(STR(raw_parent), STR(raw_kind), STR(raw_id), STR(raw_text), STR(raw_style),
            STR(raw_action_name), int64_t width, int64_t height) {
    COPY(parent);
    COPY(kind);
    COPY(id);
    COPY(text);
    COPY(style);
    COPY(action_name);
    GtkWidget *p = find(parent), *w;
    const char *signal = NULL;
    if (!strcmp(kind, "row") || !strcmp(kind, "col")) {
        w = gtk_box_new(!strcmp(kind, "row") ? GTK_ORIENTATION_HORIZONTAL : GTK_ORIENTATION_VERTICAL,
                        atoi(text));
    } else if (!strcmp(kind, "formscroll")) {
        w = gtk_scrolled_window_new();
        gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(w), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC);
        gtk_scrolled_window_set_propagate_natural_height(GTK_SCROLLED_WINDOW(w), TRUE);
        gtk_scrolled_window_set_max_content_height(GTK_SCROLLED_WINDOW(w), 535);
    } else if (!strcmp(kind, "scroll")) {
        w = gtk_scrolled_window_new();
        gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(w), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC);
    } else if (!strcmp(kind, "canvas") || !strcmp(kind, "pages")) {
        w = canvas(!strcmp(kind, "pages"));
    } else if (!strcmp(kind, "entry") || !strcmp(kind, "date") || !strcmp(kind, "filter")) {
        w = gtk_entry_new();
        if (!strcmp(kind, "date")) {
            gtk_entry_set_icon_from_icon_name(GTK_ENTRY(w), GTK_ENTRY_ICON_SECONDARY,
                                              "x-office-calendar-symbolic");
            g_signal_connect(w, "icon-press", G_CALLBACK(popup_date), NULL);
        }
        gtk_entry_set_placeholder_text(GTK_ENTRY(w), text);
        gtk_editable_set_width_chars(GTK_EDITABLE(w), 5);
        signal = !strcmp(kind, "filter") ? "changed" : "activate";
        if (!strcmp(kind, "filter")) {
            g_object_set_data(G_OBJECT(w), "filter", GINT_TO_POINTER(1));
            g_signal_connect(w, "activate", G_CALLBACK(action), "choose");
        }
    } else if (!strcmp(kind, "secret")) {
        w = gtk_password_entry_new();
        gtk_password_entry_set_show_peek_icon(GTK_PASSWORD_ENTRY(w), TRUE);
        signal = "activate";
    } else if (!strcmp(kind, "notes")) {
        w = gtk_text_view_new();
        gtk_text_view_set_wrap_mode(GTK_TEXT_VIEW(w), GTK_WRAP_WORD_CHAR);
    } else if (!strcmp(kind, "select")) {
        g_auto(GStrv) items = g_strsplit(text, "\n", -1);
        w = gtk_drop_down_new_from_strings((const char *const *)items);
    } else if (!strcmp(kind, "check")) {
        w = gtk_check_button_new_with_label(text);
        signal = "toggled";
    } else if (!strcmp(kind, "label")) {
        w = gtk_label_new(text);
        gtk_label_set_xalign(GTK_LABEL(w), 0);
        gtk_label_set_ellipsize(GTK_LABEL(w), PANGO_ELLIPSIZE_END);
        if (*text)
            gtk_widget_set_tooltip_text(w, text);
    } else {
        w = !strcmp(kind, "icon") ? gtk_button_new_from_icon_name(text)
                                  : gtk_button_new_with_label(text);
        signal = "clicked";
    }
    remember(w, id);
    if (*style)
        gtk_widget_add_css_class(w, style);
    if (signal && *action_name) {
        g_object_set_data_full(G_OBJECT(w), "action", action_name, g_free);
        g_signal_connect(w, signal, G_CALLBACK(action), g_steal_pointer(&action_name));
    }
    gtk_widget_set_hexpand(w, width < 0);
    gtk_widget_set_vexpand(w, height < 0);
    gtk_widget_set_size_request(w, abs((int)width), abs((int)height));
    if (GTK_IS_BOX(p))
        gtk_box_append(GTK_BOX(p), w);
    else if (GTK_IS_WINDOW(p))
        gtk_window_set_child(GTK_WINDOW(p), w);
    else
        gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(p), w);
}
void bg_set(STR(raw_id), STR(raw_text)) {
    COPY(id);
    COPY(text);
    GtkWidget *w = find(id);
    if (GTK_IS_EDITABLE(w))
        gtk_editable_set_text(GTK_EDITABLE(w), text);
    else if (GTK_IS_LABEL(w)) {
        gtk_label_set_text(GTK_LABEL(w), text);
        gtk_widget_set_tooltip_text(w, text);
    } else if (GTK_IS_TEXT_VIEW(w))
        gtk_text_buffer_set_text(gtk_text_view_get_buffer(GTK_TEXT_VIEW(w)), text, -1);
    else if (GTK_IS_DROP_DOWN(w))
        gtk_drop_down_set_selected(GTK_DROP_DOWN(w), atoi(text));
    else if (GTK_IS_CHECK_BUTTON(w))
        gtk_check_button_set_active(GTK_CHECK_BUTTON(w), !strcmp(text, "1"));
    else
        gtk_widget_set_tooltip_text(w, text);
}
void bg_sensitive(STR(raw_id), bool value) {
    COPY(id);
    gtk_widget_set_sensitive(find(id), value);
}
void bg_visible(STR(raw_id), bool value) {
    COPY(id);
    gtk_widget_set_visible(find(id), value);
}
void bg_focus(STR(raw_id)) {
    COPY(id);
    gtk_widget_grab_focus(find(id));
}
void bg_active(STR(raw_id), bool value) {
    COPY(id);
    if (value)
        gtk_widget_add_css_class(find(id), "active");
    else
        gtk_widget_remove_css_class(find(id), "active");
}
uint64_t bg_get(STR(raw_id), char *buf, size_t n) {
    COPY(id);
    GtkWidget *w = find(id);
    g_autofree char *s = NULL;
    if (GTK_IS_EDITABLE(w))
        s = g_strdup(gtk_editable_get_text(GTK_EDITABLE(w)));
    else if (GTK_IS_TEXT_VIEW(w)) {
        GtkTextBuffer *b = gtk_text_view_get_buffer(GTK_TEXT_VIEW(w));
        GtkTextIter start, end;
        gtk_text_buffer_get_bounds(b, &start, &end);
        s = gtk_text_buffer_get_text(b, &start, &end, FALSE);
    } else if (GTK_IS_DROP_DOWN(w))
        s = g_strdup_printf("%u", gtk_drop_down_get_selected(GTK_DROP_DOWN(w)));
    else if (GTK_IS_CHECK_BUTTON(w))
        s = g_strdup(gtk_check_button_get_active(GTK_CHECK_BUTTON(w)) ? "1" : "0");
    if (!s)
        return 0;
    if (n)
        memcpy(buf, s, MIN(n, strlen(s)));
    return strlen(s);
}
uint64_t bg_next(char *buf, size_t n) {
    while (!queue.length)
        g_main_context_iteration(NULL, TRUE);
    if (!n)
        return strlen(g_queue_peek_head(&queue));
    g_autofree char *s = g_queue_pop_head(&queue);
    n = MIN(n, strlen(s));
    memcpy(buf, s, n);
    return n;
}
int64_t bg_width(STR(raw_id)) {
    COPY(id);
    return gtk_widget_get_width(find(id));
}
int64_t bg_height(STR(raw_id)) {
    COPY(id);
    return gtk_widget_get_height(find(id));
}
static gboolean do_scroll(gpointer widget) {
    GtkAdjustment *v = gtk_scrolled_window_get_vadjustment(widget);
    gtk_adjustment_set_value(v, GPOINTER_TO_INT(g_object_get_data(widget, "top")));
    return G_SOURCE_REMOVE;
}
void bg_scroll(STR(raw_id), int64_t top) {
    COPY(id);
    GtkWidget *w = find(id);
    g_object_set_data(G_OBJECT(w), "top", GINT_TO_POINTER(top));
    g_idle_add_full(G_PRIORITY_DEFAULT_IDLE, do_scroll, g_object_ref(w), g_object_unref);
}

void bg_begin(STR(raw_id), int64_t height) {
    COPY(id);
    GtkWidget *w = find(id);
    Canvas *c = current = g_object_get_data(G_OBJECT(w), "canvas");
    if (gtk_drawing_area_get_content_height(GTK_DRAWING_AREA(w)) != height)
        gtk_drawing_area_set_content_height(GTK_DRAWING_AREA(w), height);
    int scale = gtk_widget_get_scale_factor(w);
    int h = height > 0 ? height : gtk_widget_get_height(w);
    if (c->surface)
        cairo_surface_destroy(c->surface);
    c->surface =
        cairo_image_surface_create(CAIRO_FORMAT_ARGB32, gtk_widget_get_width(w) * scale, h * scale);
    cairo_surface_set_device_scale(c->surface, scale, scale);
    c->cr = cairo_create(c->surface);
    c->layout = gtk_widget_create_pango_layout(w, NULL);
    pango_layout_set_ellipsize(c->layout, PANGO_ELLIPSIZE_END);
    pango_layout_set_single_paragraph_mode(c->layout, TRUE);
    g_array_set_size(c->hits, 0);
    c->hovered = -1;
}
static void color(STR(raw_color)) {
    COPY(color);
    GdkRGBA rgba;
    if (!gdk_rgba_parse(&rgba, color))
        gdk_rgba_parse(&rgba, "#888888");
    gdk_cairo_set_source_rgba(current->cr, &rgba);
}
#define BOUNDS int64_t x, int64_t y, int64_t w, int64_t h
void bg_rect(BOUNDS, STR(ink)) {
    if (w < 1 || h < 1)
        return;
    color(ink, ink_len);
    cairo_rectangle(current->cr, x, y, w, h);
    cairo_fill(current->cr);
}
void bg_text(BOUNDS, STR(ink), int64_t size, int64_t flags, STR(text)) {
    if (w < 1 || h < 1)
        return;
    Canvas *c = current;
    color(ink, ink_len);
    PangoFontDescription *font = pango_font_description_new();
    pango_font_description_set_family(font, flags & 4 ? "Geist Mono, monospace" : "Inter, sans-serif");
    pango_font_description_set_absolute_size(font, size * PANGO_SCALE);
    if (flags & 8)
        pango_font_description_set_weight(font, PANGO_WEIGHT_SEMIBOLD);
    pango_layout_set_font_description(c->layout, font);
    pango_font_description_free(font);
    pango_layout_set_width(c->layout, w * PANGO_SCALE);
    pango_layout_set_alignment(c->layout, flags & 3);
    pango_layout_set_text(c->layout, text, text_len);
    int th;
    pango_layout_get_pixel_size(c->layout, NULL, &th);
    cairo_save(c->cr);
    cairo_rectangle(c->cr, x, y, w, h);
    cairo_clip(c->cr);
    cairo_move_to(c->cr, x, y + (h - th) / 2);
    pango_cairo_show_layout(c->cr, c->layout);
    cairo_restore(c->cr);
}
void bg_hit(BOUNDS, STR(name), STR(tip)) {
    Hit hit = {x, y, w, h, g_strndup(name, name_len), g_strndup(tip, tip_len)};
    g_array_append_val(current->hits, hit);
}
void bg_finish(void) {
    g_object_unref(current->layout);
    cairo_destroy(current->cr);
    gtk_widget_queue_draw(current->area);
    current = NULL;
}
void bg_open(STR(raw_url)) {
    COPY(url);
    g_app_info_launch_default_for_uri_async(url, NULL, NULL, NULL, NULL);
}
void bg_notify(STR(raw_title), STR(raw_body)) {
    COPY(title);
    COPY(body);
    if (!g_application_get_dbus_connection(G_APPLICATION(app)))
        return;
    GNotification *n = g_notification_new(title);
    g_notification_set_body(n, body);
    g_application_send_notification(G_APPLICATION(app), NULL, n);
    g_object_unref(n);
}
static void done(GObject *worker, GAsyncResult *result, gpointer unused) {
    g_autofree char *out = NULL, *err = NULL;
    gboolean ok = g_subprocess_communicate_utf8_finish(G_SUBPROCESS(worker), result, &out, &err, NULL) &&
                  g_subprocess_get_successful(G_SUBPROCESS(worker));
    g_autofree char *s = g_strconcat(ok ? "done " : "error ", ok ? out : err, NULL);
    emit(s);
}
void bg_worker(STR(raw_arg), STR(raw_path)) {
    COPY(arg);
    COPY(path);
    GSubprocess *p = g_subprocess_new(G_SUBPROCESS_FLAGS_STDOUT_PIPE | G_SUBPROCESS_FLAGS_STDERR_PIPE,
                                      NULL, "/proc/self/exe", arg, path, NULL);
    if (!p) {
        emit("error Could not launch worker");
        return;
    }
    g_subprocess_communicate_utf8_async(p, NULL, NULL, done, NULL);
    g_object_unref(p);
}
static guint monitor_timeout;
static gboolean flush_changes(gpointer unused) {
    monitor_timeout = 0;
    emit("changed");
    return G_SOURCE_REMOVE;
}
static void changed(GFileMonitor *m, GFile *f, GFile *other, GFileMonitorEvent ev, gpointer data) {
    if (monitor_timeout)
        g_source_remove(monitor_timeout);
    monitor_timeout = g_timeout_add(160, flush_changes, NULL);
}
void bg_watch(STR(raw_path)) {
    COPY(path);
    GFile *f = g_file_new_for_path(path);
    GFileMonitor *m = g_file_monitor_directory(f, G_FILE_MONITOR_NONE, NULL, NULL);
    if (m) {
        g_ptr_array_add(monitors, m);
        g_signal_connect(m, "changed", G_CALLBACK(changed), NULL);
    }
    g_object_unref(f);
}
void bg_unwatch(void) { g_ptr_array_set_size(monitors, 0); }

// An interactive subprocess exchanges newline-delimited messages. A pending
// read retains the stream until it finishes, even if the user cancels.
static GSubprocess *child;
static GDataInputStream *stream;
static void read_line(GObject *src, GAsyncResult *result, gpointer unused) {
    g_autofree char *line =
        g_data_input_stream_read_line_finish_utf8(G_DATA_INPUT_STREAM(src), result, NULL, NULL);
    if (src != G_OBJECT(stream))
        return;
    if (!line) {
        emit("eof");
        g_clear_object(&stream);
        g_clear_object(&child);
        return;
    }
    g_autofree char *s = g_strconcat("line ", line, NULL);
    emit(s);
    g_data_input_stream_read_line_async(stream, G_PRIORITY_DEFAULT, NULL, read_line, NULL);
}
void bg_cancel(void) {
    if (child)
        g_subprocess_force_exit(child);
    g_clear_object(&stream);
    g_clear_object(&child);
}
void bg_spawn(STR(raw_mode), STR(raw_arg), STR(raw_dir)) {
    COPY(mode);
    COPY(arg);
    COPY(dir);
    bg_cancel();
    child = g_subprocess_new(G_SUBPROCESS_FLAGS_STDIN_PIPE | G_SUBPROCESS_FLAGS_STDOUT_PIPE, NULL,
                             "/proc/self/exe", mode, arg, dir, NULL);
    if (!child) {
        emit("eof");
        return;
    }
    stream = g_data_input_stream_new(g_subprocess_get_stdout_pipe(child));
    g_data_input_stream_read_line_async(stream, G_PRIORITY_DEFAULT, NULL, read_line, NULL);
}
void bg_reply(STR(text)) {
    if (!child)
        return;
    GOutputStream *out = g_subprocess_get_stdin_pipe(child);
    if (!g_output_stream_write_all(out, text, text_len, NULL, NULL, NULL) ||
        !g_output_stream_write_all(out, "\n", 1, NULL, NULL, NULL))
        bg_cancel();
}
static void picked(GObject *src, GAsyncResult *result, gpointer unused) {
    g_autoptr(GFile) file = gtk_file_dialog_open_finish(GTK_FILE_DIALOG(src), result, NULL);
    if (!file)
        return;
    g_autofree char *path = g_file_get_path(file);
    if (path) {
        g_autofree char *s = g_strconcat("file ", path, NULL);
        emit(s);
    }
}
void bg_file(void) {
    g_autoptr(GtkFileDialog) dialog = gtk_file_dialog_new();
    gtk_file_dialog_open(dialog, main_window, NULL, picked, NULL);
}
