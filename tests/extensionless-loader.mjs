export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context)
  } catch (error) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../')
    const hasExtension = /\.[a-z0-9]+$/i.test(specifier)

    if (error?.code === 'ERR_MODULE_NOT_FOUND' && relative && !hasExtension) {
      return nextResolve(specifier + '.js', context)
    }

    throw error
  }
}
