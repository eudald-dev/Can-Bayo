/** Pantalla de arranque (UI-018). Su HTML, su CSS, la animación y el tope de 4 s viven en
 *  index.html para verse antes de que cargue el JavaScript; aquí solo se avisa de que la
 *  primera pantalla ya tiene algo que enseñar y se sabe cuándo se va. */

/** La primera pantalla ya pinta datos (de caché o del servidor): que se retire. Repetirlo no hace nada. */
export function splashDone(): void {
  (window as Window & { __splash?: () => void }).__splash?.();
}

/** ¿Sigue delante la pantalla de arranque? */
export const booting = (): boolean => document.documentElement.classList.contains('boot');

/** Se cumple cuando la pantalla de arranque empieza a irse (o enseguida, si ya no está). */
export const splashGone: Promise<void> = new Promise((resolve) => {
  if (!booting()) resolve();
  else addEventListener('splashout', () => resolve(), { once: true });
});
