import type { FastifyPluginAsync } from "fastify";

export const catalogRoutes: FastifyPluginAsync = async (app) => {
  app.get("/products", async () => ({
    items: await app.store.listProducts()
  }));

  app.get("/products/:productId", async (request, reply) => {
    const { productId } = request.params as { productId: string };
    const product = await app.store.findProduct(productId);

    if (!product) {
      reply.code(404);
      return { message: "Product not found." };
    }

    return { item: product };
  });
};
