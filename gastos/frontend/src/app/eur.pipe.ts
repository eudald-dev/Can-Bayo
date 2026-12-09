import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'eur', standalone: true })
export class EurPipe implements PipeTransform {
  // useGrouping 'always': "5.550,00 €" (por defecto es-ES no separa los miles con 4 cifras).
  private fmt = new Intl.NumberFormat('es-ES', {
    style: 'currency', currency: 'EUR', useGrouping: 'always' as unknown as boolean,
  });
  transform(value: number | null | undefined): string {
    return this.fmt.format(value ?? 0);
  }
}
