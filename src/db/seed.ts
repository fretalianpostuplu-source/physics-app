import { Folder, Formula, PhysicsSymbol, AppSettings } from '../types/models';
type MathNodeItem = Formula['lhs'][number];

function sym(
  id: string,
  base: string,
  opts?: { sub?: MathNodeItem[]; sup?: MathNodeItem[]; vector?: boolean; abs?: boolean }
) {
  return { id, type: 'symbol' as const, base, ...opts };
}

function op(id: string, value: '+' | '-' | '±' | '·' | '=') {
  return { id, type: 'operator' as const, value };
}

function frac(id: string, num: MathNodeItem[], den: MathNodeItem[]) {
  return { id, type: 'fraction' as const, num, den };
}

function root(id: string, content: MathNodeItem[], index?: MathNodeItem[]) {
  return { id, type: 'root' as const, content, ...(index ? { index } : {}) };
}

export const initialFolders: Folder[] = [
  { id: 'f-mech', parentId: null, name: 'Механика', icon: 'Compass', order: 1 },
  { id: 'f-mech-dyn', parentId: 'f-mech', name: 'Динамика', icon: 'Activity', order: 1 },
  { id: 'f-mech-osc', parentId: 'f-mech', name: 'Колебания', icon: 'RefreshCw', order: 2 },
  { id: 'f-elec', parentId: null, name: 'Электродинамика', icon: 'Zap', order: 2 },
  { id: 'f-elec-stat', parentId: 'f-elec', name: 'Электростатика', icon: 'Cpu', order: 1 },
  { id: 'f-elec-mag', parentId: 'f-elec', name: 'Магнетизм', icon: 'Magnet', order: 2 },
  { id: 'f-quant', parentId: null, name: 'Квантовая физика', icon: 'Atom', order: 3 },
  { id: 'f-quant-phot', parentId: 'f-quant', name: 'Фотоны', icon: 'Sun', order: 1 },
];

export const initialFormulas: Formula[] = [
  {
    id: 'form-newton2',
    folderId: 'f-mech-dyn',
    title: 'Второй закон Ньютона',
    lhs: [sym('n2-lhs-F', 'F', { vector: true })],
    rhsParts: [
      [
        sym('n2-rhs-m', 'm'),
        op('n2-rhs-dot', '·'),
        sym('n2-rhs-a', 'a', { vector: true })
      ]
    ],
    variables: [
      { tileKey: 'F', node: sym('var-n2-F', 'F', { vector: true }), description: 'Сила', unit: 'Н' },
      { tileKey: 'm', node: sym('var-n2-m', 'm'), description: 'Масса тела', unit: 'кг' },
      { tileKey: 'a', node: sym('var-n2-a', 'a', { vector: true }), description: 'Ускорение', unit: 'м/с²' }
    ],
    enabled: true,
    masteryCount: 0,
    totalAttempts: 0,
    correctAttempts: 0
  },
  {
    id: 'form-gravity',
    folderId: 'f-mech-dyn',
    title: 'Закон всемирного тяготения',
    lhs: [sym('grav-lhs-F', 'F')],
    rhsParts: [
      [
        sym('grav-rhs-G', 'G'),
        op('grav-rhs-dot1', '·'),
        frac(
          'grav-rhs-frac',
          [
            sym('grav-rhs-m1', 'm', { sub: [sym('grav-rhs-m1-sub', '1')] }),
            op('grav-rhs-dot2', '·'),
            sym('grav-rhs-m2', 'm', { sub: [sym('grav-rhs-m2-sub', '2')] })
          ],
          [
            sym('grav-rhs-r', 'r', { sup: [sym('grav-rhs-r-sup', '2')] })
          ]
        )
      ]
    ],
    variables: [
      { tileKey: 'F', node: sym('var-grav-F', 'F'), description: 'Сила гравитационного притяжения', unit: 'Н' },
      { tileKey: 'G', node: sym('var-grav-G', 'G'), description: 'Гравитационная постоянная', unit: 'Н·м²/кг²' },
      { tileKey: 'm_1', node: sym('var-grav-m1', 'm', { sub: [sym('var-grav-m1-s', '1')] }), description: 'Масса первого тела', unit: 'кг' },
      { tileKey: 'm_2', node: sym('var-grav-m2', 'm', { sub: [sym('var-grav-m2-s', '2')] }), description: 'Масса второго тела', unit: 'кг' },
      { tileKey: 'r', node: sym('var-grav-r', 'r'), description: 'Расстояние между центрами масс', unit: 'м' }
    ],
    enabled: true,
    masteryCount: 0,
    totalAttempts: 0,
    correctAttempts: 0
  },
  {
    id: 'form-pendulum',
    folderId: 'f-mech-osc',
    title: 'Период математического маятника',
    lhs: [sym('pend-lhs-T', 'T')],
    rhsParts: [
      [
        sym('pend-rhs-2', '2'),
        sym('pend-rhs-pi', 'π'),
        op('pend-rhs-dot', '·'),
        root('pend-rhs-root', [
          frac('pend-rhs-frac', [sym('pend-rhs-l', 'l')], [sym('pend-rhs-g', 'g')])
        ])
      ]
    ],
    variables: [
      { tileKey: 'T', node: sym('var-pend-T', 'T'), description: 'Период колебаний', unit: 'с' },
      { tileKey: 'l', node: sym('var-pend-l', 'l'), description: 'Длина маятника', unit: 'м' },
      { tileKey: 'g', node: sym('var-pend-g', 'g'), description: 'Ускорение свободного падения', unit: 'м/с²' }
    ],
    enabled: true,
    masteryCount: 0,
    totalAttempts: 0,
    correctAttempts: 0
  },
  {
    id: 'form-coulomb',
    folderId: 'f-elec-stat',
    title: 'Закон Кулона',
    lhs: [sym('coul-lhs-F', 'F')],
    rhsParts: [
      [
        sym('coul-rhs-k', 'k'),
        op('coul-rhs-dot1', '·'),
        frac(
          'coul-rhs-frac',
          [
            sym('coul-rhs-q1', 'q', { abs: true, sub: [sym('coul-rhs-q1-s', '1')] }),
            op('coul-rhs-dot2', '·'),
            sym('coul-rhs-q2', 'q', { abs: true, sub: [sym('coul-rhs-q2-s', '2')] })
          ],
          [
            sym('coul-rhs-r', 'r', { sup: [sym('coul-rhs-r-s', '2')] })
          ]
        )
      ]
    ],
    variables: [
      { tileKey: 'F', node: sym('var-coul-F', 'F'), description: 'Сила Кулона', unit: 'Н' },
      { tileKey: 'k', node: sym('var-coul-k', 'k'), description: 'Коэффициент пропорциональности', unit: 'Н·м²/Кл²' },
      { tileKey: '|q_1|', node: sym('var-coul-q1', 'q', { abs: true, sub: [sym('var-coul-q1-s', '1')] }), description: 'Модуль первого заряда', unit: 'Кл' },
      { tileKey: '|q_2|', node: sym('var-coul-q2', 'q', { abs: true, sub: [sym('var-coul-q2-s', '2')] }), description: 'Модуль второго заряда', unit: 'Кл' },
      { tileKey: 'r', node: sym('var-coul-r', 'r'), description: 'Расстояние между зарядами', unit: 'м' }
    ],
    enabled: true,
    masteryCount: 0,
    totalAttempts: 0,
    correctAttempts: 0
  },
  {
    id: 'form-ampere',
    folderId: 'f-elec-mag',
    title: 'Сила Ампера',
    lhs: [sym('amp-lhs-FA', 'F', { sub: [sym('amp-lhs-FA-sub', 'А')] })],
    rhsParts: [
      [
        sym('amp-rhs-I', 'I'),
        op('amp-rhs-dot1', '·'),
        sym('amp-rhs-B', 'B'),
        op('amp-rhs-dot2', '·'),
        sym('amp-rhs-l', 'l'),
        op('amp-rhs-dot3', '·'),
        sym('amp-rhs-sina', 'sin α')
      ]
    ],
    variables: [
      { tileKey: 'F_А', node: sym('var-amp-FA', 'F', { sub: [sym('var-amp-FA-sub', 'А')] }), description: 'Сила Ампера', unit: 'Н' },
      { tileKey: 'I', node: sym('var-amp-I', 'I'), description: 'Сила тока в проводнике', unit: 'А' },
      { tileKey: 'B', node: sym('var-amp-B', 'B'), description: 'Модуль вектора магнитной индукции', unit: 'Тл' },
      { tileKey: 'l', node: sym('var-amp-l', 'l'), description: 'Длина проводника в магнитном поле', unit: 'м' },
      { tileKey: 'sin α', node: sym('var-amp-sina', 'sin α'), description: 'Синус угла между проводником и вектором B', unit: '' }
    ],
    enabled: true,
    masteryCount: 0,
    totalAttempts: 0,
    correctAttempts: 0
  },
  {
    id: 'form-lorentz',
    folderId: 'f-elec-mag',
    title: 'Сила Лоренца',
    lhs: [sym('lor-lhs-Fl', 'F', { sub: [sym('lor-lhs-Fl-sub', 'л')] })],
    rhsParts: [
      [
        sym('lor-rhs-q', 'q', { abs: true }),
        op('lor-rhs-dot1', '·'),
        sym('lor-rhs-v', 'v'),
        op('lor-rhs-dot2', '·'),
        sym('lor-rhs-B', 'B'),
        op('lor-rhs-dot3', '·'),
        sym('lor-rhs-sina', 'sin α')
      ]
    ],
    variables: [
      { tileKey: 'F_л', node: sym('var-lor-Fl', 'F', { sub: [sym('var-lor-Fl-sub', 'л')] }), description: 'Сила Лоренца', unit: 'Н' },
      { tileKey: '|q|', node: sym('var-lor-q', 'q', { abs: true }), description: 'Модуль электрического заряда частицы', unit: 'Кл' },
      { tileKey: 'v', node: sym('var-lor-v', 'v'), description: 'Скорость заряженной частицы', unit: 'м/с' },
      { tileKey: 'B', node: sym('var-lor-B', 'B'), description: 'Модуль вектора магнитной индукции', unit: 'Тл' },
      { tileKey: 'sin α', node: sym('var-lor-sina', 'sin α'), description: 'Синус угла между скоростью и вектором B', unit: '' }
    ],
    enabled: true,
    masteryCount: 0,
    totalAttempts: 0,
    correctAttempts: 0
  },
  {
    id: 'form-photon-energy',
    folderId: 'f-quant-phot',
    title: 'Энергия фотона',
    lhs: [sym('phot-lhs-E', 'E')],
    rhsParts: [
      [
        sym('phot-rhs1-h', 'h'),
        op('phot-rhs1-dot', '·'),
        sym('phot-rhs1-nu', 'ν')
      ],
      [
        frac(
          'phot-rhs2-frac',
          [
            sym('phot-rhs2-h', 'h'),
            op('phot-rhs2-dot', '·'),
            sym('phot-rhs2-c', 'c')
          ],
          [
            sym('phot-rhs2-lambda', 'λ')
          ]
        )
      ]
    ],
    variables: [
      { tileKey: 'E', node: sym('var-phot-E', 'E'), description: 'Энергия фотона', unit: 'Дж' },
      { tileKey: 'h', node: sym('var-phot-h', 'h'), description: 'Постоянная Планка', unit: 'Дж·с' },
      { tileKey: 'ν', node: sym('var-phot-nu', 'ν'), description: 'Частота излучения', unit: 'Гц' },
      { tileKey: 'c', node: sym('var-phot-c', 'c'), description: 'Скорость света в вакууме', unit: 'м/с' },
      { tileKey: 'λ', node: sym('var-phot-lambda', 'λ'), description: 'Длина волны излучения', unit: 'м' }
    ],
    enabled: true,
    masteryCount: 0,
    totalAttempts: 0,
    correctAttempts: 0
  }
];

export const initialSymbols: PhysicsSymbol[] = [
  { id: 'sym-F', tileKey: 'F', node: sym('s-F', 'F'), defaultDescription: 'Сила', defaultUnit: 'Н', category: 'Механика' },
  { id: 'sym-m', tileKey: 'm', node: sym('s-m', 'm'), defaultDescription: 'Масса', defaultUnit: 'кг', category: 'Механика' },
  { id: 'sym-a', tileKey: 'a', node: sym('s-a', 'a'), defaultDescription: 'Ускорение', defaultUnit: 'м/с²', category: 'Механика' },
  { id: 'sym-G', tileKey: 'G', node: sym('s-G', 'G'), defaultDescription: 'Гравитационная постоянная', defaultUnit: 'Н·м²/кг²', category: 'Механика' },
  { id: 'sym-r', tileKey: 'r', node: sym('s-r', 'r'), defaultDescription: 'Расстояние / радиус', defaultUnit: 'м', category: 'Механика' },
  { id: 'sym-T', tileKey: 'T', node: sym('s-T', 'T'), defaultDescription: 'Период колебаний', defaultUnit: 'с', category: 'Механика' },
  { id: 'sym-l', tileKey: 'l', node: sym('s-l', 'l'), defaultDescription: 'Длина', defaultUnit: 'м', category: 'Механика' },
  { id: 'sym-g', tileKey: 'g', node: sym('s-g', 'g'), defaultDescription: 'Ускорение свободного падения', defaultUnit: 'м/с²', category: 'Механика' },
  { id: 'sym-k', tileKey: 'k', node: sym('s-k', 'k'), defaultDescription: 'Коэффициент пропорциональности', defaultUnit: 'Н·м²/Кл²', category: 'Электродинамика' },
  { id: 'sym-q', tileKey: 'q', node: sym('s-q', 'q'), defaultDescription: 'Электрический заряд', defaultUnit: 'Кл', category: 'Электродинамика' },
  { id: 'sym-I', tileKey: 'I', node: sym('s-I', 'I'), defaultDescription: 'Сила тока', defaultUnit: 'А', category: 'Электродинамика' },
  { id: 'sym-B', tileKey: 'B', node: sym('s-B', 'B'), defaultDescription: 'Магнитная индукция', defaultUnit: 'Тл', category: 'Электродинамика' },
  { id: 'sym-v', tileKey: 'v', node: sym('s-v', 'v'), defaultDescription: 'Скорость', defaultUnit: 'м/с', category: 'Механика' },
  { id: 'sym-E', tileKey: 'E', node: sym('s-E', 'E'), defaultDescription: 'Энергия', defaultUnit: 'Дж', category: 'Квантовая физика' },
  { id: 'sym-h', tileKey: 'h', node: sym('s-h', 'h'), defaultDescription: 'Постоянная Планка', defaultUnit: 'Дж·с', category: 'Квантовая физика' },
  { id: 'sym-nu', tileKey: 'ν', node: sym('s-nu', 'ν'), defaultDescription: 'Частота', defaultUnit: 'Гц', category: 'Квантовая физика' },
  { id: 'sym-c', tileKey: 'c', node: sym('s-c', 'c'), defaultDescription: 'Скорость света', defaultUnit: 'м/с', category: 'Квантовая физика' },
  { id: 'sym-lambda', tileKey: 'λ', node: sym('s-lambda', 'λ'), defaultDescription: 'Длина волны', defaultUnit: 'м', category: 'Квантовая физика' }
];

export const initialSettings: AppSettings = {
  id: 'main',
  theme: 'light',
  trainingMode: 'classic',
  requiredCorrectCount: 2,
  repeatInterval: 5,
  showVariableNames: false
};

