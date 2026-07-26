import { spring } from './spring';

export const listContainer = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
    },
  },
};

export const listItem = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: spring },
  exit: { opacity: 0, scale: 0.95, transition: { duration: 0.15 } },
};
