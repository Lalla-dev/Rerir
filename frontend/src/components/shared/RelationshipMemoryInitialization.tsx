import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { fade } from '../../lib/motion';

const messages = [
  "Reading conversations...",
  "Understanding relationships...",
  "Building your workspace...",
];

export function RelationshipMemoryInitialization() {
  const [messageIndex, setMessageIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % messages.length);
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  // Generate particles for the rose curve
  // Rose curve formula: r = a * cos(k * theta)
  // We'll use k = 4 (8 petals) and animate particles along the curve
  const particles = Array.from({ length: 40 }).map((_, i) => {
    const theta = (i / 40) * Math.PI * 2;
    const delay = i * 0.05;
    return { id: i, theta, delay };
  });

  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] w-full p-8">
      <div className="relative w-48 h-48 mb-12 flex items-center justify-center">
        {/* Glow effect */}
        <motion.div 
          className="absolute inset-0 bg-purple-500 rounded-full blur-3xl opacity-20"
          animate={{ scale: [1, 1.2, 1], opacity: [0.1, 0.3, 0.1] }}
          transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
        />
        
        {/* Particles blooming (Rose Curve) */}
        {particles.map((p) => (
          <motion.div
            key={p.id}
            className="absolute w-1.5 h-1.5 bg-purple-500 rounded-full shadow-[0_0_8px_rgba(168,85,247,0.8)]"
            initial={{ opacity: 0, scale: 0, x: 0, y: 0 }}
            animate={{ 
              opacity: [0, 1, 0],
              scale: [0, 1.5, 0],
              // Animate from center outwards along the rose curve path, then back
              x: [
                0, 
                Math.cos(p.theta) * Math.cos(4 * p.theta) * 80, 
                0
              ],
              y: [
                0, 
                Math.sin(p.theta) * Math.cos(4 * p.theta) * 80, 
                0
              ]
            }}
            transition={{
              duration: 3,
              repeat: Infinity,
              delay: p.delay,
              ease: "easeInOut"
            }}
          />
        ))}
      </div>

      <div className="flex flex-col items-center gap-3">
        <h2 className="text-sm font-bold text-gray-900 tracking-widest uppercase">
          Relationship Memory
        </h2>
        <div className="h-6 relative w-64 flex justify-center">
          <motion.p
            key={messageIndex}
            {...fade}
            className="text-sm text-gray-500 italic absolute"
          >
            {messages[messageIndex]}
          </motion.p>
        </div>
      </div>
    </div>
  );
}
