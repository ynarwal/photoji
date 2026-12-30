// The browser refuses to send a form with half a date in it, but can't show why while that field is in a closed group.
export function openForRefusedField(form: HTMLFormElement): void {
  form.addEventListener(
    "invalid",
    (e) => {
      const group = e.target instanceof Element ? e.target.closest("details") : null;
      if (group) group.open = true;
    },
    { capture: true },
  );
}
