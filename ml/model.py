"""U-Net implemented from scratch in PyTorch.

Encoder: four blocks (default 32/64/128/256 filters), each two 3x3 conv + BatchNorm + ReLU,
followed by 2x2 max-pooling. Bottleneck: 512 filters. Decoder: transposed-convolution
upsampling, concatenation with the matching encoder feature map (skip connection) and a
conv block. Padding of 1 keeps spatial size, so the output has the input's height and width.
The final 1x1 convolution returns *logits*; apply ``sigmoid`` to obtain cloud scores.
Input height/width must be divisible by ``2 ** len(encoder_filters)`` (16 by default).
"""

from __future__ import annotations

from collections.abc import Sequence

import torch
from torch import nn


class ConvBlock(nn.Module):
    def __init__(self, in_ch: int, out_ch: int) -> None:
        super().__init__()
        self.block = nn.Sequential(
            nn.Conv2d(in_ch, out_ch, 3, padding=1, bias=False),
            nn.BatchNorm2d(out_ch),
            nn.ReLU(inplace=True),
            nn.Conv2d(out_ch, out_ch, 3, padding=1, bias=False),
            nn.BatchNorm2d(out_ch),
            nn.ReLU(inplace=True),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.block(x)


class UNet(nn.Module):
    def __init__(
        self,
        in_channels: int = 4,
        out_channels: int = 1,
        encoder_filters: Sequence[int] = (32, 64, 128, 256),
        bottleneck_filters: int = 512,
    ) -> None:
        super().__init__()
        self.in_channels = in_channels
        self.out_channels = out_channels
        self.encoder_filters = tuple(encoder_filters)
        self.bottleneck_filters = bottleneck_filters
        self.divisor = 2 ** len(self.encoder_filters)

        self.encoders = nn.ModuleList()
        prev = in_channels
        for f in self.encoder_filters:
            self.encoders.append(ConvBlock(prev, f))
            prev = f
        self.pool = nn.MaxPool2d(2)
        self.bottleneck = ConvBlock(prev, bottleneck_filters)

        self.upsamples = nn.ModuleList()
        self.decoders = nn.ModuleList()
        prev = bottleneck_filters
        for f in reversed(self.encoder_filters):
            self.upsamples.append(nn.ConvTranspose2d(prev, f, kernel_size=2, stride=2))
            self.decoders.append(ConvBlock(2 * f, f))  # f (upsampled) + f (skip)
            prev = f
        self.head = nn.Conv2d(prev, out_channels, kernel_size=1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h, w = x.shape[-2:]
        if h % self.divisor or w % self.divisor:
            raise ValueError(
                f"Input size {h}x{w} must be divisible by {self.divisor} for this U-Net."
            )
        skips = []
        for encoder in self.encoders:
            x = encoder(x)
            skips.append(x)
            x = self.pool(x)
        x = self.bottleneck(x)
        for up, decoder, skip in zip(self.upsamples, self.decoders, reversed(skips), strict=True):
            x = decoder(torch.cat([up(x), skip], dim=1))
        return self.head(x)

    def architecture_config(self) -> dict:
        """Everything needed to rebuild this network (stored in checkpoints)."""
        return {
            "name": "UNet",
            "in_channels": self.in_channels,
            "out_channels": self.out_channels,
            "encoder_filters": list(self.encoder_filters),
            "bottleneck_filters": self.bottleneck_filters,
        }


def build_model(config: dict) -> UNet:
    if config.get("name") != "UNet":
        raise ValueError(f"Unsupported architecture: {config.get('name')!r}")
    return UNet(
        in_channels=int(config["in_channels"]),
        out_channels=int(config["out_channels"]),
        encoder_filters=tuple(int(f) for f in config["encoder_filters"]),
        bottleneck_filters=int(config["bottleneck_filters"]),
    )
