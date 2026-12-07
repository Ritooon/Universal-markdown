// A small in-window text prompt (webviews do not support window.prompt).

export function promptText(title: string, initial: string, okLabel: string, cancelLabel: string): Promise<string | null> {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const box = document.createElement("form");
    box.className = "modal";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", title);
    const label = document.createElement("label");
    label.textContent = title;
    const input = document.createElement("input");
    input.type = "text";
    input.value = initial;
    input.spellcheck = false;
    label.append(input);
    const buttons = document.createElement("div");
    buttons.className = "modal-buttons";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = cancelLabel;
    const ok = document.createElement("button");
    ok.type = "submit";
    ok.className = "primary";
    ok.textContent = okLabel;
    buttons.append(cancel, ok);
    box.append(label, buttons);
    backdrop.append(box);
    document.body.append(backdrop);

    const previous = document.activeElement as HTMLElement | null;
    const close = (value: string | null) => {
      backdrop.remove();
      previous?.focus();
      resolve(value);
    };
    box.addEventListener("submit", (e) => {
      e.preventDefault();
      close(input.value.trim() || null);
    });
    cancel.addEventListener("click", () => close(null));
    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop) close(null);
    });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close(null);
      }
    });

    input.focus();
    // Select the name without its extension, as file managers do.
    const dot = initial.lastIndexOf(".");
    input.setSelectionRange(0, dot > 0 ? dot : initial.length);
  });
}
