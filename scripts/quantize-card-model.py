# Shrink the card model for the web: python quantize-card-model.py model.onnx cards-gen3-w8.onnx
#
# Weight-only int8 quantization. Each Conv weight is stored as int8 with one scale per output channel,
# plus a DequantizeLinear node that turns it back into float32. The app asks ONNX Runtime to fold those
# nodes away when it loads the model (session.disable_quant_qdq), so it runs as an ordinary float model:
# same speed and almost the same accuracy, at about a quarter of the download.
#
# Needs: pip install onnx numpy
import sys

import numpy as np
import onnx
from onnx import helper, numpy_helper

src, dst = sys.argv[1], sys.argv[2]
model = onnx.load(src)
graph = model.graph
opset = max(o.version for o in model.opset_import if o.domain in ('', 'ai.onnx'))
assert opset >= 13, f'per-channel DequantizeLinear needs opset 13+, the model has {opset}'

initializers = {i.name: i for i in graph.initializer}
conv_weights = sorted({n.input[1] for n in graph.node if n.op_type == 'Conv' and n.input[1] in initializers})
dequantize = []
for name in conv_weights:
    w = numpy_helper.to_array(initializers[name]).astype(np.float32)
    largest = np.abs(w.reshape(w.shape[0], -1)).max(axis=1)
    scale = np.where(largest > 0, largest / 127.0, 1.0).astype(np.float32)
    q = np.clip(np.round(w / scale.reshape(-1, *([1] * (w.ndim - 1)))), -127, 127).astype(np.int8)
    graph.initializer.remove(initializers[name])
    graph.initializer.extend([
        numpy_helper.from_array(q, name + '_q'),
        numpy_helper.from_array(scale, name + '_scale'),
        numpy_helper.from_array(np.zeros(w.shape[0], dtype=np.int8), name + '_zp'),
    ])
    dequantize.append(helper.make_node('DequantizeLinear', [name + '_q', name + '_scale', name + '_zp'], [name], axis=0, name=name + '_dq'))

nodes = list(graph.node)
del graph.node[:]
graph.node.extend(dequantize + nodes)
onnx.checker.check_model(model)
onnx.save(model, dst)
print(f'opset {opset}: quantized {len(conv_weights)} conv weights')
