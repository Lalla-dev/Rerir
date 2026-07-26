import { slideUp, spring } from './slide';

export const cardTransition = {
  layout: true,
  initial: slideUp.initial,
  animate: slideUp.animate,
  exit: { opacity: 0, scale: 0.95, transition: { duration: 0.2 } },
  transition: slideUp.transition,
};

export const hoverScale = {
  whileHover: { scale: 1.02 },
  whileTap: { scale: 0.98 },
  transition: spring,
};
