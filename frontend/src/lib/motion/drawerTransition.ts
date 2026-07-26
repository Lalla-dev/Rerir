import { spring } from './spring';

export const drawerTransition = {
  initial: { x: "100%" },
  animate: { x: 0 },
  exit: { x: "100%" },
  transition: { ...spring, damping: 32 }, // slightly heavier damping for large sliding panels
};

export const drawerOverlayTransition = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.2 },
};
