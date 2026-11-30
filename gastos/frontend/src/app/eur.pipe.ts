import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'eur', standalone: true })
export class EurPipe implements PipeTransform {
  private fmt = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
  transform(value: number | null | undefined): string {
    return this.fmt.format(value ?? 0);
  }
}
