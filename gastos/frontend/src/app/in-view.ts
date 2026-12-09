import { DestroyRef, Directive, ElementRef, afterNextRender, inject, output } from '@angular/core';

/** Avisa cuando el elemento se acerca a la pantalla (600 px antes). Sirve para pintar
 *  las listas largas por tramos: solo se crea el DOM de lo que se va a ver. */
@Directive({ selector: '[appInView]', standalone: true })
export class InViewDirective {
  appInView = output<void>();

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      let raf = 0;
      const io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        this.appInView.emit();
        // Si tras pintar el tramo nuevo sigue a la vista, el observador no volvería a avisar
        // (no cambia isIntersecting): se vuelve a observar cuando Angular ya ha pintado.
        io.unobserve(el);
        raf = requestAnimationFrame(() => (raf = requestAnimationFrame(() => io.observe(el))));
      }, { rootMargin: '600px 0px' });
      io.observe(el);
      destroyRef.onDestroy(() => { cancelAnimationFrame(raf); io.disconnect(); });
    });
  }
}
