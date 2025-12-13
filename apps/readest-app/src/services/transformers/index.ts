import type { Transformer } from './types';
import { bionicReadingTransformer } from './bionicReading';
import { footnoteTransformer } from './footnote';
import { inlineTranslationTransformer } from './inlineTranslation';
import { languageTransformer } from './language';
import { punctuationTransformer } from './punctuation';
import { whitespaceTransformer } from './whitespace';
import { sanitizerTransformer } from './sanitizer';
import { simpleccTransformer } from './simplecc';
import { styleTransformer } from './style';

export const availableTransformers: Transformer[] = [
  punctuationTransformer,
  footnoteTransformer,
  languageTransformer,
  styleTransformer,
  whitespaceTransformer,
  bionicReadingTransformer, // 仿生阅读
  inlineTranslationTransformer, // 行内翻译
  sanitizerTransformer,
  simpleccTransformer,
  // Add more transformers here
];
