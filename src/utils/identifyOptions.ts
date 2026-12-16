import type { Formula } from '../types/models';

export interface IdentifyOption {
  id: string;
  title: string;
  isCorrect: boolean;
}

export function buildIdentifyOptions(
  correctFormula: Formula,
  allFormulas: Formula[],
  count: number = 4
): IdentifyOption[] {
  const options: IdentifyOption[] = [
    {
      id: correctFormula.id,
      title: correctFormula.title,
      isCorrect: true,
    },
  ];

  const others = allFormulas.filter((f) => f.id !== correctFormula.id);
  // Shuffle others
  const shuffled = [...others].sort(() => Math.random() - 0.5);

  for (const f of shuffled) {
    if (options.length >= count) break;
    options.push({
      id: f.id,
      title: f.title,
      isCorrect: false,
    });
  }

  // Shuffle final options
  return options.sort(() => Math.random() - 0.5);
}

