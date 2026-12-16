import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        home: 'index.html',
        admin: 'admin.html',
        payment: 'payment.html',
        paymentSuccess: 'payment-success.html',
      },
    },
  },
});
