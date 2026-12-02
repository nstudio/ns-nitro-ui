package com.margelo.nitro.app.synthengine

import android.os.Build
import com.margelo.nitro.core.ArrayBuffer
import java.security.MessageDigest

class HybridPlatformBench : HybridPlatformBenchSpec() {
  override fun add(a: Double, b: Double): Double = a + b

  override fun formatRecord(label: String, score: Double, index: Double): String =
    "[Kotlin#${index.toInt()}] $label => ${(score * 100.0).toInt()}"

  override fun sha256(data: ArrayBuffer): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val bytes = ByteArray(data.size)
    data.getBuffer(false).get(bytes)
    return digest.digest(bytes).joinToString("") { "%02x".format(it) }
  }

  override fun sha256String(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256")
    return digest.digest(input.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
  }

  override fun deviceModel(): String = Build.MODEL

  override fun cachedDeviceModel(): String = Build.MODEL

  companion object : HybridPlatformBenchSpec.Companion {
    override fun constructor(): HybridPlatformBench = HybridPlatformBench()
    override fun addStatic(a: Double, b: Double): Double = a + b
  }
}
