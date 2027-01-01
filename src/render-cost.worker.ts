// Checking a software driver can itself block for a second. Keep this off the UI thread.
// Only the yes/no result leaves this worker. No device identifiers are retained.
function softwareRenderer() {
  try {
    const context = new OffscreenCanvas(1, 1).getContext('webgl2', { antialias: false, depth: false })
    const info = context?.getExtension('WEBGL_debug_renderer_info')
    return (
      !!info &&
      /SwiftShader|llvmpipe|softpipe|software|WARP|Microsoft Basic Render/i.test(
        context!.getParameter(info.UNMASKED_RENDERER_WEBGL),
      )
    )
  } catch {
    return false
  }
}

postMessage(softwareRenderer())
