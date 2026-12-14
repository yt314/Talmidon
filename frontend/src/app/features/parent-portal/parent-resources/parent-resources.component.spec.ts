import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PortalResource } from '../../resources/resources.models';
import { ResourcesService } from '../../resources/resources.service';
import { ParentPortalService } from '../parent-portal.service';
import { ParentResourcesComponent } from './parent-resources.component';

const resource = (id: string, studentId: string, studentName: string): PortalResource => ({
  id,
  studentId,
  studentName,
  title: `דף ${id}`,
  url: `https://example.com/${id}.pdf`,
  description: null,
  createdAt: '2026-03-10T14:00:00Z',
});

const twoChildren = [
  { id: 's1', fullName: 'נועה' },
  { id: 's2', fullName: 'איתי' },
];

/**
 * חומרי הלימוד של ילדי ההורה, לצפייה בלבד. עם יותר מילד אחד יש סינון, והוא נעשה
 * על החומרים שכבר נטענו, בלי קריאה נוספת לשרת.
 */
describe('ParentResourcesComponent', () => {
  let resources: { myChildrensResources: ReturnType<typeof vi.fn> };
  let portal: { myChildren: ReturnType<typeof vi.fn> };

  function render() {
    TestBed.configureTestingModule({
      imports: [ParentResourcesComponent],
      providers: [
        { provide: ResourcesService, useValue: resources },
        { provide: ParentPortalService, useValue: portal },
      ],
    });
    const fixture = TestBed.createComponent(ParentResourcesComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      text: () => {
        fixture.detectChanges();
        return fixture.nativeElement.textContent as string;
      },
    };
  }

  beforeEach(() => {
    resources = {
      myChildrensResources: vi.fn(() =>
        of([resource('r1', 's1', 'נועה'), resource('r2', 's2', 'איתי')]),
      ),
    };
    portal = { myChildren: vi.fn(() => of([{ id: 's1', fullName: 'נועה' }])) };
  });

  it('מציגה את החומרים של כל הילדים', () => {
    const { text } = render();

    expect(text()).toContain('דף r1');
    expect(text()).toContain('דף r2');
  });

  it('בזמן הטעינה — שלד, לא "אין חומרי לימוד"', () => {
    resources.myChildrensResources.mockReturnValue(of());
    const { fixture, text } = render();

    expect(fixture.nativeElement.querySelector('.skeleton')).not.toBeNull();
    expect(text()).not.toContain('אין חומרי לימוד להצגה');
  });

  it('בלי חומרים — מצב ריק עם הסבר', () => {
    resources.myChildrensResources.mockReturnValue(of([]));
    const { text } = render();

    expect(text()).toContain('אין חומרי לימוד להצגה');
  });

  it('שגיאה בטעינה — הטעינה נעצרת ומוצג מצב ריק', () => {
    resources.myChildrensResources.mockReturnValue(throwError(() => new Error('x')));
    const { component, text } = render();

    expect(component['loading']()).toBe(false);
    expect(text()).toContain('אין חומרי לימוד להצגה');
  });

  it('ילד/ה אחד/ת — בלי סינון ובלי שם הילד/ה ליד כל חומר', () => {
    const { fixture } = render();

    expect(fixture.nativeElement.querySelector('p-select')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('נועה');
  });

  it('כמה ילדים — סינון ושם הילד/ה ליד כל חומר', () => {
    portal.myChildren.mockReturnValue(of(twoChildren));
    const { fixture, text } = render();

    expect(text()).toContain('איתי');
    expect(fixture.nativeElement.querySelector('p-select')).not.toBeNull();
  });

  it('בחירת ילד/ה מסננת בלי לפנות שוב לשרת; ניקוי הבחירה מחזיר את הכול', () => {
    portal.myChildren.mockReturnValue(of(twoChildren));
    const { component, text } = render();

    component['selectedChildId'].set('s2');
    expect(component['resources']().map((r) => r.id)).toEqual(['r2']);
    expect(text()).not.toContain('דף r1');

    component['selectedChildId'].set(null);
    expect(component['resources']()).toHaveLength(2);
    expect(resources.myChildrensResources).toHaveBeenCalledTimes(1);
  });

  it('רשימת הילדים לא נטענה — החומרים עדיין מוצגים', () => {
    portal.myChildren.mockReturnValue(throwError(() => new Error('x')));
    const { component, text } = render();

    expect(component['children']()).toEqual([]);
    expect(text()).toContain('דף r1');
  });
});
