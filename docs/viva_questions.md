# Viva questions and answers

Study these until you can answer in your own words. Where an answer mentions measured results, use *your* numbers from `artifacts/metrics/`. Every team member should be able to explain the whole pipeline.

**1. What is a CNN and why use one for images?**

A convolutional neural network applies small learnable filters across the image, sharing weights across positions. This exploits local spatial structure and translation invariance with far fewer parameters than a dense network, so it learns edges, textures and shapes hierarchically.

**2. What is semantic segmentation, and how does it differ from classification?**

Classification gives one label per image; semantic segmentation gives a label per pixel. Here every pixel is cloud or clear, so the output is a mask the same size as the input.

**3. Explain the U-Net architecture.**

An encoder-decoder CNN. The encoder halves resolution at each level to capture context, a bottleneck sits at the bottom, and the decoder upsamples back with transposed convolutions. Skip connections concatenate each encoder feature map into the decoder level of the same resolution. The head is a 1×1 conv giving one logit per pixel. The architecture is width-configurable: the shipped CPU-trained model uses 16/32/64/128 filters and a 256-filter bottleneck (1.94 M parameters); the full-width 32/64/128/256 + 512 configuration (7.76 M) is available for GPU training.

**4. What do the encoder and the decoder each do?**

The encoder compresses the image into increasingly abstract, low-resolution features (what is there). The decoder reconstructs full-resolution predictions (where it is) using those features.

**5. Why are skip connections important?**

Pooling discards fine spatial detail. Concatenating same-resolution encoder features back into the decoder restores sharp boundaries, which matters for cloud edges, and also eases gradient flow.

**6. Why four input channels, and what do they represent?**

Red, green, blue and near-infrared (Landsat 8 bands 4, 3, 2, 5). Visible bands show clouds as bright; near-infrared adds information that can help separate clouds from some bright surfaces. The order is a fixed contract between training and inference.

**7. What is near-infrared and why might it help?**

Light at about 0.85–0.88 µm, just beyond visible. Surfaces and clouds reflect it differently from visible light. Whether it improves this model is an empirical question; the optional RGB vs RGB+NIR experiment was not run in this CPU-only build, so we do not claim a gain from NIR.

**8. What would happen if you fed a normal RGB photo to the model?**

It would be invalid: the model needs four bands in 16-bit Landsat-style digital numbers. The API rejects files with fewer than four bands or non-uint16 data rather than returning misleading predictions.

**9. What data augmentation did you use and why?**

The eight flips/rotations, applied identically to image, mask and validity mask. Satellite imagery has no canonical orientation, so these transforms create realistic variety and reduce overfitting without changing labels.

**10. Explain binary cross-entropy loss.**

For each pixel it penalizes the negative log-likelihood of the true label under the predicted probability. We use the logits form (BCEWithLogits), which is numerically stable because it fuses the sigmoid and the log.

**11. Explain Dice loss.**

Soft Dice = 2·|P∩T| / (|P|+|T|) computed on probabilities; the loss is 1 − Dice. It measures overlap directly and is insensitive to class imbalance, with a smoothing term so empty masks are well-defined.

**12. Why combine BCE and Dice?**

BCE gives smooth per-pixel gradients and stable early training; Dice optimizes region overlap and handles imbalance. The 0.5/0.5 mix trains stably and favours accurate regions. Both ignore nodata pixels.

**13. Define IoU and Dice, and how do they relate?**

IoU = TP/(TP+FP+FN); Dice = 2TP/(2TP+FP+FN). They are monotonically related (Dice = 2·IoU/(1+IoU)), so they rank models identically; Dice just weights overlap more.

**14. What are precision and recall here? Which matters more?**

Precision = TP/(TP+FP): of pixels called cloud, how many are. Recall = TP/(TP+FN): of real cloud pixels, how many were found. It depends on the use: masking for clear-sky analysis favours recall (do not miss cloud); avoiding discarding good data favours precision. The threshold trades them off.

**15. Why is pixel accuracy a weak metric?**

It counts all pixels equally, so on mostly-clear scenes a model that predicts 'clear' everywhere scores high. IoU, Dice, precision and recall focus on the cloud class.

**16. What is overfitting and how did you detect and limit it?**

Fitting training data too closely so performance on new data drops. We monitor validation loss and IoU per epoch, use augmentation, weight decay, plateau LR reduction, and early stopping on validation IoU, and keep the best-validation checkpoint.

**17. What is data leakage, and where could it happen in this project?**

Information from evaluation data influencing training. Splitting patches randomly would put neighbouring tiles of one scene in both training and validation. We split by whole scenes, derive normalization statistics from training scenes only, and select the threshold on validation, never on test.

**18. How was the decision threshold chosen, and why not tune it on the test set?**

By sweeping 0.05–0.95 on validation patches and taking the highest pooled IoU; the sweep selected 0.40 (validation IoU 0.8249). Tuning on test would make the test score optimistic because the test set would no longer be unseen.

**19. Why are test scenes evaluated as complete scenes?**

The official test labels are full-scene masks, not per-patch masks. We stitch the non-overlapping patch predictions using positions encoded in their names, crop the padding, and compare with the full reference, scene by scene.

**20. How are test patches positioned in a scene?**

Patch names are patch_{index}_{row}_by_{col}_{scene}; row/col are 1-indexed tile positions. A tile covers rows (row−1)·384…row·384. The padded canvas is cropped with a centred floor offset to the reference mask size.

**21. What is the difference between the official and valid-pixel evaluation?**

The official script scores every pixel of the cropped scene, including the zero margin. Our valid-pixel protocol excludes nodata pixels, as the product requires for coverage. We report both.

**22. How is cloud coverage computed?**

Predicted cloud pixels divided by valid pixels, times 100, with nodata excluded. Clear coverage is 100 minus that. Both change with the threshold, and both are model predictions, not ground truth.

**23. How does the threshold slider update results without re-running the model?**

The backend stores the sigmoid scores (16-bit) for the analysis. A new threshold just recomputes the binary mask and coverage from the stored scores, which is fast and exact.

**24. Are the sigmoid outputs probabilities?**

They are scores in [0,1] and often loosely called probabilities, but they are not guaranteed to be calibrated. We call them model cloud scores.

**25. How do you handle images larger than 384 × 384?**

Sliding-window inference with overlapping tiles (96-px overlap), a triangular blending window, zero padding for small images, and removal of padding afterwards. A test shows tiled equals whole-image inference for a pixelwise model, so there are no seams.

**26. What is GeoTIFF, and what do CRS and the geotransform mean?**

A TIFF with georeferencing metadata. The CRS (coordinate reference system) says how coordinates map to the Earth; the geotransform maps pixel indices to coordinates (origin and pixel size). We read and display them but do not reproject.

**27. Why use Rasterio?**

It wraps GDAL to read multi-band GeoTIFFs with band descriptions, nodata values, CRS and transforms, and supports windowed and downsampled reads for previews.

**28. How do you treat nodata pixels?**

A pixel is nodata if all four bands are zero (the scene margin). It gets a validity mask, is set to zero after normalization, and is excluded from the loss, metrics and coverage. Files that declare a different nodata value are converted to zero first.

**29. Why must the user confirm the band order for uploads?**

If the file's metadata does not name its bands, the order is ambiguous and a wrong order silently degrades predictions. The UI shows previews of each selected band and requires confirmation; ambiguous or invalid selections are rejected.

**30. Why does normalization use training statistics only?**

Using validation/test statistics would leak information, and normalizing each upload by its own statistics would change the data distribution the model was trained on. The saved statistics are applied identically at train and serve time.

**31. What is inference, and how is it done efficiently on CPU?**

Inference is running the trained network on new data without gradients (inference mode). On CPU we batch tiles, cap image size, run one analysis at a time, and load the model once at startup.

**32. What does generalization mean, and what limits it here?**

Performing well on unseen data. The model was trained and tested on Landsat 8 Level-1 data from 38-Cloud, so other sensors, processing levels, or very different scenes may degrade accuracy.

**33. How do you know the stitching and evaluation code is correct?**

A synthetic scene is padded, cut into official-named tiles and passed through a hand-built perfect detector; stitching, cropping and scoring must return exactly IoU 1.0 and the right pixel counts. Metrics are also tested with hand-computed confusion matrices.

**34. Which parts of the system are tested, and what was not verified?**

ML, API and frontend have automated suites and an end-to-end browser run. The real 38-Cloud data has been verified and used for training and official test evaluation; public deployment is the remaining external step; local Docker serving and the 35-check verifier pass, and the process is
documented in deployment.md.

**35. What are the main limitations and future improvements?**

Landsat 8 only; thin cloud/haze counted as cloud; shadows not modelled; bright surfaces can confuse the model; scores uncalibrated; CPU size limits. Future: shadow class, more sensors, calibration, georeferenced overlays, GPU serving.
