---
title: "【永久】图寻精确定位的特征识别方法"
slug: "zaay532vghs6cu7r"
path: ["世界教程","寻友教程","专题"]
updatedAt: "2026-06-09T06:49:24.000Z"
wordCount: 6457
source: "https://www.yuque.com/chaofun/tuxun/zaay532vghs6cu7r"
---

> 作者：鸮熊
>

## 目录
+ [0. 快速秘籍](#0-快速秘籍)
+ [1. 概述](#1-概述)
+ [2. 道路特征](#2-道路特征)
+ [3. 地形特征](#3-地形特征)
+ [4. 设施特征](#4-设施特征)
+ [5. 道路走向的准确判断](#5-道路走向的准确判断)
+ [6. 特征识别的综合运用](#6-特征识别的综合运用)
+ [7. 附录：一种通过防撞护栏判别道路行驶方向的方法](#7-附录一种通过防撞护栏判别道路行驶方向的方法)

## 0. 快速秘籍
在游戏过程中连续两次点击键盘的“N”键，即可得到屏幕正上方指向正北的俯视视角。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443453496-5d91ed6c-8ec3-46fb-8533-9ed1d78084c0.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

根据在此视角下获得到道路走向，在地图上寻找角度相符的道路，即可找到场景的精确位置。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443453805-03b15858-6319-42d9-8f0b-1285f9a3b3ee.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

如果您未能如愿寻获精确位置，也行可以通过阅读下文获得一些帮助。

## 1. 概述
### 1.1. 特征的定义
精确定位的首要问题，是判断场景是否具备精确位置的条件。一个场景能够被精确定位，通常只需要依靠少数几个特征，能够识别这些特征，在地图中比对并比中相应的特征，将能够极大提高精确定位的概率。

**特征识别示例：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443454176-62e2c51a-6fdd-4e47-b97c-d8932b7cec50.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

图纸圈出了3个特征，其中蓝色框的特征为新西兰特有的路桩样式，可以帮助识别出国家，确认场景位于新西兰；

黄色框中的特征为一座孤立，规模可观的火山，容易在较小比例尺的地图中识别，可以帮助把场景范围缩小到一个较小的区域；

红色框中的特征为一处弯道，需要在较大比例尺的地图中识别，实现对场景位置的精确定位。

**对这三类特征进行定义：**

宏观特征：可以确定国家/地区，或者大国中特定区域的特征；

中观特征：距离场景较远，可以用于构建局部地形地貌特点的特征；

微观特征：距离场景较近，可以用于精准定位的特征。

由于宏观特征在《图寻文档》中有较为详细的介绍，本文主要介绍中观、微观特征的识别和运用。

### 1.2. 方法论
特征识别的一般顺序，是由宏观到中观，再由中观到微观，先识别宏观特征，再做中观建构，最后微观定位。对宏观特征有较好的把握，能够有较高的准确性识别出国家/地区和区域，将对进一步精确定位创造良好条件。

特征的形式多种多样，包括且不限于道路、山体、水体、聚落、道路设施等。

特征能够被用于定位，在于特征具有相对稀缺性。地球表面的景观千姿百态，而相似的气候区又遍布各个大洲，高山无处不有，河流肆意奔流，地形的起伏和道路的弯折看似并不稀有，然而一旦圈定在较小的范围内，就可能成为区域中少有甚至唯一的特征点。

同时又由于特征的稀缺具有相对性，在中观建构和微观定位时，又需要避免只看一处，在进入扫图状态之前，耐心观察，多捕捉到几个特征点，完善中观地形的建构，能够少走弯路，更快更准的找到精确位置。

积极的精确定位还需要克服第一印象和求稳思想。第一印象虽然重要，但当观察到可信的特征时，需要摆脱第一印象的束缚，线索通常比感觉更可信。特征有明确指向性时，果断选择指向的区域，得分的期望值要高于点击平衡点的求稳策略。

## 2. 道路特征
道路特征是非常重要的一类特征，几乎所有的场景都出现在道路上，所有寻找精确定位的努力也几乎都以对路结束。进入场景的第一步，就是识别道路的特征和特点。

### 2.1. 道路等级
根据地图中道路标注的颜色，将道路等级分为以下几个级别：

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443454580-d0bbdf97-d41a-429b-b16a-9a71bf55256a.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

快速路：以深黄标记，通常为双向分离的全封闭高速公路，是公路网的核心，在路网中最为稀缺，线索价值高；

主干路：以浅黄标记，通常不封闭，道路设置完善，较稀缺，线索价值高；

次干路：以深灰标记，道路规模与主干路相似或略低，在小区域内具有稀缺性，线索价值一般；

支路：以浅灰标记，是路网的毛细血管，数量庞大，小比例尺下地图中通常不显示，扫图中很容易被忽略。

**在地图中查找道路的方法论：**

大路为主，小路兼捕。不能确定道路等级时，宜按照较高等级找路，同时留意是否存在角度非常合适的较低等级道路。街景覆盖稀疏的区域，道路是稀缺特征，找到精确道路的机会更大。

#### 技巧：关联道路识别
有时场景本身位于小路上，但附近可观察到级别更高的道路，此时可先猜测高等级道路的走向，通过高等级道路和场景道路的相对位置关系，间接查找场景位置。

#### 关联道路识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443454937-cc0590d8-cb86-4ef2-a522-eeb3115bc2fb.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443455373-be6fb059-b036-4582-9edc-7c51d566c7f6.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443455788-d463bfd9-8296-4f56-9070-ff5fed1feb8f.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443457250-29f85db1-d009-41f5-bef7-bb1bb0f2d2ef.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

场景初步识别为西班牙，阿尔梅里亚附近山脉南侧平原。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443457661-b3820d50-c706-4e20-aa0f-197e7a814203.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

观察东视角，识别场景东侧紧邻一条南北走向高级别道路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443458138-e8ece153-2d1d-41b2-92ed-7028b783dc01.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443458518-c02e3e14-e1d0-4abe-8505-fd077502e8aa.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

#### 技巧：道路节点识别
最常见的道路节点为道路交叉，无论是立体交叉，还是平面交叉，都很容易在较小比例尺的地图上进行识别。对高等级道路交叉的识别，可迅速将考察目标压缩到少数几个点。

此外，有时能在道路上观察到如调头曲线的特殊节点结构，此类结构可在较大比例尺的地图中识别。

#### 道路节点识别示例：识别调头曲线
![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443458917-c748b852-088a-472e-afd0-8951d39290f9.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443459263-466b0332-9758-400f-abd4-c0215ed46fba.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 2.2. 道路微观走向
在游戏过程中连续两次点击键盘的“N”键，即可得到屏幕正上方指向正北的俯视视角。这便是我们可以得到的基础道路特征：道路走向。

场景视野内的道路受视距限制，通常长度较短，仅可以观察到道路的微观走向，即道路本身走向和两侧的第一个转弯方向。场景位置的道路微观走向大致可以分为几类：

长直线；曲线；直线一侧带曲线；直线两侧带曲线。其中后3类微观走向均可以为精确定位提供参考。

#### 微观走向识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443459753-534dab1e-4d58-4a37-a1aa-e3fa1e5aeea6.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443460197-f06f6ce3-8e1a-408a-b497-c460afb845dd.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443460562-d0fe4f63-8dda-4474-9ad7-744d19400b71.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

场景初步识别为俄罗斯，科米共和国某处主干路/次干路，进行微观走向识别：道路南侧较顺直，北侧附带弯道。对道路微观特征进行建构。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443460991-d615d25a-10ea-47d3-b68b-1b1736862190.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443461265-1cf5cac5-9933-429b-87d0-58ad98440950.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 2.3. 道路中观走向
当猜测的区域内存在多条可能的道路，或者一条道路存在多个路段时，需要将道路的走向建构拓展到视距以外，构建中观尺度上的道路特征，以便从更小比例尺的地图中进行识别比对。

平坦低山地区的道路线位会避免过多弯曲，减少绕路，故可以对视野内道路走向进行线性回归，推测道路的中观走向。以下以红色线条表示微观走向，以黄色线条表示推测的中观走向。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443461556-d0d9dd7f-a3fd-4302-8a77-d15159d2c364.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_26%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特别的，当场景位置处于1处弯道时且两侧没有观察到其他弯道时，场景位置的道路特征应为一个较显著的拐点。

#### 道路中观走向识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443461902-4713ca2b-fa8a-4bb1-b656-cdd5281213e8.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443462357-8260a63b-b27d-417b-aa37-7eec133e3604.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443462856-fc72eee1-32fa-4940-9bea-269e9a621599.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443463282-3573a383-6c7f-4f04-a988-ff8780efef9b.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443463833-410d39b2-d6a2-4b43-85e8-9d6145779338.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

场景初步识别为墨西哥，下加利福尼亚州某处主干路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443464177-c12f8a73-3df3-43e2-bcb6-15b62400b93f.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**进行中观走向识别，道路北侧附带弯道：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443464555-c593240c-c7b4-4863-93a0-7aef8eff069b.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

道路南侧附带弯道，根据构建的道路走向，线形回归推测道路中观走向：

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443465072-386edbac-974a-46f8-8ff0-e317b22e2fab.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

对路段中观走向进行划分，识别可能的路段（蓝色线）和不太可能的路段（红色线）：

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443465419-cc101f8f-3cd7-4104-ae19-7e8d6279343d.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443465755-57ff3d4a-1b65-4578-b4dc-48b425322367.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

## 3. 地形特征
地形地貌的建构是中观区域识别的关键，地形的特征识别点包含河流、湖泊和海洋、山地、聚落等。

### 3.1. 河流
河流是文明的发源地，最古老的人类文明总是出现在河流周边。相应的，道路也难免与河流产生联系，或并行，或相交，观察到河流的存在，将对精确定位提供一个非常有效的参考点。

特别的，场景中的河流并不总是可以被直接观察到，但有些道路特征可以提示河流存在的可能，这些特征包括：

桥梁：桥梁通常提示河流的存在，并可以将场景的查找范围锁定在道路与桥梁的交叉点。

断头路：如果观察到一段断头路（如T字路口），且断头路的尽头是绿地或繁茂的植物丛，则提示河滩的存在。

#### 河流识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443466223-409c9738-3c82-41f2-b558-96f71b8ece9a.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443466718-c43896dd-ee91-49f5-a31a-e86a38593b1a.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443467153-8c911b65-5ab6-4281-b901-8600ee8d3148.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443467668-a0262460-aea8-40f3-8322-1c13fa219983.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443468071-0d76792d-1de0-4ac0-9a6b-162c002e8593.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

根据场景信息做出区域猜测：场景位于南非N12道路，Beaufort West以南段的某处。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443468465-df48a1e9-1098-48d5-946e-8f9f75abb2a6.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_24%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特征识别：南向视角道路栏杆样式局部突变，提示桥梁和河流的存在。如果视野清晰，还可以通过两侧栏杆的位置不对称性，间接判断路桥相交位置的河流走向。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443469535-9f8309fa-72e4-47ca-a446-34d48ab2b5c7.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443469964-8cea76f9-71ee-4ba1-97c7-3054df7572a6.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 3.2. 湖泊和海洋
世界的人口和经济活动很大比例分布与海岸线附近，海洋和大型湖泊等水体，是一类地图通常会清晰标注的地形特征（巴西：啊对对对），可以较容易从地图上识别和找到。尤其是海洋，可将查找范围从面压缩到海岸线，减小扫图范围。

湖泊和海洋识别方法论：有岛看岛，无岛看岸。岛屿是一类容易识别，且相对海岸线更为稀缺的特征。而受观察视角限制，准确的识别海岸线的走向有时并不容易。

#### 海洋识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443470360-15471ba7-8a39-48ab-8679-afd61d3ee832.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443470810-f4d03a28-480c-46d9-a63a-be534cdf7170.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443471323-182df314-e3bd-45a1-877c-b36ec8706930.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443471754-e01e9e85-038d-4537-9dbf-a784dc5d9aaa.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443472156-c563059b-6944-48b9-8b22-2d8e5ea803b6.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

场景初步识别为夏威夷某海岛东北海岸线上主干路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443472560-ab2d2253-cf1f-43ca-b351-74e3be22d2c2.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特征识别：东北视角海洋存在岛屿。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443472973-d1d2542d-e47b-42b5-9f0e-3c0935b97dd9.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443473307-2c9872b7-4f75-48da-bb5c-c6e6bd2bec01.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特别的，场景中的海洋、湖泊并不总是可以被直接观察到，但海洋的存在可以被注意到。海洋的最高点总是海平面，而陆地的最低点也通常是海平面，所以如果视角的某一方向格外的空旷，则需要考虑这一方向上大型水体的存在。

**不可见海洋识别示例（道路中观走向示例场景）：**

南偏西视角存在显著空旷区域，提示该方向上海洋存在的可能性。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443473717-7e62dc50-3be5-4b66-ab29-7ddda3fbc78c.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443474107-b1c5f6fe-8179-45c0-9c6a-f14baec8c7a0.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 3.3. 山体
山地具有地球上最壮丽的景观。山地最大的特征就是地形复杂，环境严苛，限制了人类的活动。通常山地区域道路相对稀疏，且山体的走向既约束了道路的走向，又约束了河流的走向，从而使得道路、山谷、河流的走向存在耦合性。

在群山地区，道路常见的位置特征是一侧靠山，一侧靠谷（河），根据道路和河流的位置关系，可以排除大约一半的选项。

**山体识别的方法论：**

平地看山，山地看平，山头看巅，山脉看棱。即去识别具有稀缺性的山体特征，在平坦地区，山岭是容易识别的地貌；群山地区，山间或山地边缘的平地具有稀缺性。相对孤立的山头，海拔最高的山顶较易在地图上比对，山脉存在多个主峰时，则主要关注山谷的中观走向和场景附近山脚线的微观变化。

#### 平坦地区山体识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443474645-5866f168-1e7a-4d57-a9b1-c6851e9ad239.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443475108-1f055dc1-9e8c-48d1-a010-8f41641f1438.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443475486-d4033241-326d-4d50-84e0-28aaca21d4a1.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443476130-64e5ddf5-1d35-46d1-bbe5-5a368ada6b97.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

场景初步识别为秘鲁沿海某相对平坦地区的主干路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443476915-b9acca4e-9b5c-496f-904a-f7250cff21af.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特征识别：西视角地形整体平坦，存在孤立山地。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443478013-e35f689b-7883-4833-854f-c8c3b170d7f1.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443478339-4aeb2edf-07e6-4025-bbdb-04ec21397940.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

#### 群山地区山体识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443478662-f971c719-e0f4-4420-b067-d84267dec8c4.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443479074-334f8030-a64c-4c67-bb87-a13058a09961.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443479660-d2d3dee7-5eb5-49f6-8611-e55dedd494ed.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443480256-f0624f52-9ec8-41bc-a936-9911a4f1560e.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443480813-4aa341b1-c730-465b-b0fe-381cd8abaaa5.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

场景初步识别为蒙古西边偏北某主干路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443481230-bf4e1e4e-d6e5-42ba-b15d-40c925bf2237.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特征识别：场景内缺少显著的主峰，但南视角存在一组凸向道路的孤立山头。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443481709-19ac0147-0a9f-433d-8eda-857723236611.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443482085-e30ae58b-5474-4b89-8cef-8b8d66be0f99.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 3.4. 聚落
世间本没有路，走的人多了，也就有了路。人类活动形成的聚落就像珍珠，道路就像把珍珠串成项链的丝线。在人烟稀少的地区，聚落尤其具有稀缺性，识别到聚落，可以为精确定位提供参考点。

聚落可以是城市，可以是乡村，可以是社区。聚落可以在地图上标注了名称，也可以只显示为一团支路。

#### 标注地名的聚落识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780317550722-66bfa7c2-c146-46c5-b44d-372aa9a9f65f.png)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780317584182-9655e64d-b6dd-4505-a7da-37d5869e1485.png)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780317608312-ccd809c6-7b4f-42c3-a094-6d5d6925163a.png)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780317637692-96f41626-1ebc-4ad2-b089-a818b1067f34.png)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780317670051-8ae1cfab-4b28-4634-bd54-d6ff6b9e7128.png)

根据东视角路牌信息，场景初步识别为哈萨克斯坦阿斯塔纳西北某主干路。

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780317746593-dbaad172-c74b-42fb-b4ee-c6487095bc6c.png)

特征识别：南偏西视角，道路曲线内侧存在聚落。

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780317892739-d878f9af-0f88-464f-a262-c248379d425f.png)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780318013350-cff5b07b-82e3-47db-8a1a-97cc53b99982.png)

## 4. 设施特征
### 4.1. 路牌
在准确定位方面，没有什么比一个路牌来的更直白。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443482607-426fcc25-a4a0-48ba-bc9c-e13a2f56ec6a.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_25%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

不过在本文的技巧中，不涉及路牌提供的信息，只关注路牌存在的意义。

路牌的稀缺性在于，路牌几乎只存在于道路交叉位置，一方面，路牌提示附近有道路交叉口，可以是视距以外的交叉口，另一方面，路牌提示附近有另一条道路，可以是视距以外的道路。特别的，高等级道路的路牌相对交叉口前置较多，当您能看到路牌却看不到交叉口时，通常意味着相交道路等级较高。

#### 视距外交叉口识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443483126-66277fc9-c9d5-4dd9-bd83-1f651b3a28ac.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443483557-f3ff7049-b791-4ef6-88ad-61e3eb2ea93d.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443483973-71bd541e-e29f-4833-9a82-21085530dc72.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443484429-e1444985-e407-49a0-b274-ae0860c1ae59.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443484915-fb4541c9-6c11-4340-8514-cd6d6bb99dc8.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

场景初步识别为俄罗斯远东某主干路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443485300-45350a33-43f9-421c-a08a-29cab2a28349.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特征识别：西视角存在路牌，提示场景西侧存在交叉口，交叉口形状应为主线南侧开口T形，被交道路推测为主干路/次干路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443485772-d76596e0-4de3-4b08-bf64-0a2da7077cfb.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443486136-2ef51d1d-b007-4fec-b882-dc48de87ec8c.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

#### 视距外道路识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443486556-90e72bfd-5fdc-40e5-be28-e1ace1b630f8.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443487062-c2d60931-c6be-4bc7-949c-4b7d5f1a63a2.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443487534-8cd90612-a190-4d40-8f1b-9e9d8c70c0de.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443488074-4f84fde9-ab44-4519-87fd-05522950d770.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443488506-fd22d2ce-da4c-4c6e-a6c2-ec7280bdb3f8.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

根据地名线索，场景初步识别为荷兰Ouddrop附近某支路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443488865-79b077fc-38a7-4ee2-ad89-4b2e790f6111.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特征识别：南偏东视角存在多个路牌，提示场景南侧存在相交道路，被交道路推测为主干路/次干路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443489379-475a99e2-9500-4be3-a9a1-aff6fae1a656.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443489779-eeb275b5-386c-43ae-92a7-8cac7d577e7f.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 4.2. 里程标
里程标提供了一类关键信息，即里程桩号。里程桩号反映了道路位置到道路起点的距离。如果找到路是把扫图的范围从面压缩到了线，里程标则把线压缩到了点。

里程标的样式多种多样，以下为不同国家/地区的典型里程标示例。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443490100-d1a8ab30-f91f-4315-8e60-5ac2e219f418.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_15%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443491400-6690ae02-b6d6-4e60-9e49-6c8867c9f5ac.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_14%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443491776-7ebd983c-0a03-4d42-a1c4-4a7c7790726c.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_14%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443492219-cb0a9bc3-cc26-4397-b8d5-a2b5cb7fc859.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_11%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

里程猜测一般技巧：经过首都的道路，可以猜测道路起点为首都；不经过首都的主干路，可以猜测起点为某个方向的端点。通过区域中心城市的主干路、次干路，可以猜测道路起点为区域中心城市；里程桩号显示数字较小时，场景应位于道路起终点附件。

特别的，部分国家/地区的道路里程桩号在跨越一级行政区边界时会清零。

#### **里程标识别示例：**
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443492567-a78ca138-bc5f-4f61-b028-1bc1e59f5b79.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443492966-6696b9a9-6f51-44e4-96f0-e856400f6a30.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443494025-8394a2dc-c370-40c0-9944-3e24a2fe4991.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443494796-a8d6aeba-3494-4a18-83a9-cbe1b1444ca7.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443495210-a3cc49a6-8eb5-4ca5-ba7c-558293c12947.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

场景秘鲁山区某主干路。

特征识别：里程标显示：场景道路为PE3N，里程桩号为20km，提示场景距离PE3N起点约20km。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443495946-cdb08c94-cc83-42a1-bf57-43d96d7c9c1c.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

猜测道路起点为PE3N与PE3S交接点，根据桩号反推场景位置：

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443496340-08883b59-639c-4eba-8d4f-add1ab2de4cf.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**探访PE3N的起点桩号，平平无奇：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443496710-f2f6808a-b765-46bb-9deb-fd7f4f5a5635.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_20%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

美国州际公路里程标技巧：美国的州际公路里程，每个州单独计算，即当公路跨越州界时，桩号立即清零并重新计算。每个州内，南北向的公路总是以南端为起点，东西向的公路总是以西端为起点。特别的，州际公路的出口编号，即公路的里程桩号（中国高速公路出口编号也是如此）。

示例：图示出口位于I-65路段，肯塔基州境内，靠近田纳西州边界。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443497089-a95635d8-d24e-4720-9dd1-8ef0db227315.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_20%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 4.3. 其他设施
其他可对定位提供参考的设施包括：铁道、加油站、公园等。

铁道与道路共用路由时，可借助道路与铁路的位置关系，寻找合适的路段。相比其他人造设施，公园会在相对小比例尺的地图上标注，对于一些小型城镇，地图可能不会标注地名，也可以尝试通过公园标注识别地名。加油站通常紧邻道路，邻近城镇或路口，大比例尺地图中标注清晰便于寻找，可提供了一个微观定位的参考点。

#### 设施识别示例：
**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987263098-5ab49cd1-2f04-4da2-937d-076da04a8446.png)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987272768-283309fb-7fe9-41e3-8b8f-408e8729102a.png)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987280913-ac035ef1-821d-4236-929f-7a22574a8dc2.png)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987295380-bceece44-9816-4880-b09c-785eb12c75ed.png)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987299787-f274988b-17bf-4d45-af3d-29ca89208571.png)

**关键信息：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987322159-f1a4da6f-f6a6-4a3d-bdc9-69522ea1cca5.png)

根据地名线索，场景初步识别为纳米比亚Gobabis市内某支路。

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987341578-aee6e3da-728f-4590-ab88-db91f5869f74.png)

特征识别：北视角较空旷，空旷处存在铁路。

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987396592-5684805c-7274-40a6-8411-9ae92fbc02e3.png)

特征识别：南视角存在建筑红色屋顶，猜测为加油站。

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987429662-c5ff8b93-d9bc-487d-bfd8-e15e25f38798.png)

**查找符合特征的路段：**

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987434558-0b8a7859-5b52-4bc8-a6a6-537c8389aa59.png)

## 5. 几何特征
### 5.1. 概述
本章节内，场景精确定位的方法将由定性查找过渡到定量分析。为便于描述，引入方位角的概念，定义正北为0°，沿顺时针旋转的角度为方位角，方位角范围为0°-360°，方位角既可以描述特征的方位，也可以描述道路的走向。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443497471-edd22d3d-e251-4664-a122-e79f504aa5a9.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_23%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

当我们观察一个场景时，可以找到一个视野的中心点，所有由中心点放射出的直线（图示红色直线）均指向视野方向，所有水平线均与视野方向垂直。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443497949-e8e330f5-fe0b-4037-95e9-bc4b2d649c7b.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

由于屏幕上方存在很好的参考点，也可以将视野中心点置于屏幕上方，提高方向判别的精度。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443498317-3b6e95ad-c43c-48aa-9b31-2f70f93cae07.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_13%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443498891-1f5673bd-a2c3-4ed5-8f26-aa23ae7a8f97.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

几何法可以较高精度的识别特征的方位、道路的走向，也可以用于识别山谷的走向、海岸的形状特征。由于精确定位的容许误差约为185m，当特征方位与道路近似垂直，方位角观察的视觉误差为1°时，可以在185/sin1°≈10km范围的尺度内的特征点可靠的获取精确位置。

### 5.2. 中心线法
5.1示意图中，视野中心竖直线为中心线，将中心线瞄准目标特征，可以得到特征精确的方位角。

交点法技巧：由于两条直线可以确定一个点，两个特征的方位角应可确定唯一点位。

**交点法示例：**

特征1方位角约30°。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443499305-72cdd885-fdd1-4427-a21c-2fde49295a00.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

特征2方位角约330°。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443500397-c1c83169-4daa-4327-9d5e-34d8d55a065a.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

在地图上分别做出两个特征的方位角直线。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443500922-cb1340f8-b240-4574-bca1-e61d08392cd9.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

考察其直线交点，确认场景位置。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443501243-28796045-c38c-4bb8-964e-bce31f8140b7.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

切线法技巧：当目标特征没有明确的中心点，但有明确的边界时，可以用中心线做目标的切线。

**切线法示例：**

特征边缘切线方位角约350°。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443501652-3616098a-64ea-4bbe-9fbe-8e7658c2c9c3.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

在地图上做出切线。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443502103-dae5cba7-a925-45ff-a864-99881e9b2e01.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

考察其与道路交点，确认场景位置。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443502651-e4ff0ed8-bb04-49d2-af68-17a71f9bdf9c.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_26%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 5.3. 水平线法
5.1示意图中，视野水平线为方位角的垂线，将线状目标调整至水平，可以得到目标特征的走向方位角。由于平面上边缘是可靠的水平参考线，可以将目标特征调整至于屏幕上边缘线重合。

**水平线法示例：**

识别到场景位置道路与一条主干路相交。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443503210-cfba8030-c35c-4242-858a-78b7349f4e74.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

初步判断场景位于南非，N7道路Springbok以南某段。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443503611-0a13e962-70aa-40f4-8343-1d2afcd54945.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_24%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

将N7道路线调整至水平向，识别N7走向方位角约为60°。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443504098-bb8869b3-a565-4a99-a966-122cc39c973c.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找方位角符合的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443504581-b8b14017-f322-43d1-bc40-6d9273e0ed7b.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_22%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

### 5.4. 放射线法
5.1示意图中，视野中心的放射性均指向视野中心方向，将线状目标的极远点对准视野中心，可以得到线状目标的走向方位角。

**放射线法示例：**

**北视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443505017-8ac160aa-d47f-4384-bd5e-5ca6ee903b1a.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**东视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443505460-947c4fc6-e097-497f-9fb5-c81bf80036e6.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**南视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443505958-dc35ca62-6ff7-4c0a-b9ca-54f8de169a52.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**西视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443506450-48499349-6709-47fc-b734-774facfd30f1.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**俯视角：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443506963-e15f1739-240f-481a-874b-54d5e188249e.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

初步判断场景位于哈萨克斯坦，东北区域某主干路。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443507480-2cc68b85-19e2-421e-95f0-0e13aa5567be.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_25%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

西侧道路极远点对准视野中心，得到西侧道路方位角约为270°。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443507910-257d44ad-fc15-49d4-b40b-d9a33eaa2d9c.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

东侧道路极远点对准视野中心，得到东侧道路方位角约为30°。

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443508308-59718714-0d06-48f3-8b42-6dc9ba41e293.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_36%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**查找方位角符合的路段：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443508722-326f1830-c6d8-42ad-9b88-ab0a41028cb7.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_27%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

## 6. 特征识别的综合运用
场景识别时，应综合应用道路、地形、设施等特征，尽可能找到3-4个特征点。在扫图过程中，比中1个特征点，就有可能是精确位置，比中2的特征点，可以十拿九稳，比中3个特征点，几乎万无一失。

#### 综合运用示例1：
北视角：

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987558389-764e6338-0d77-4a4b-86bf-917cbe7a245a.png)

东视角：

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987564222-df6745bf-49d4-4e06-91db-f65309b2f244.png)

南视角：

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987570574-ce043e20-7e86-4b73-ad08-0a76d0a1d188.png)

西视角：

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987575010-ac62fe9b-acec-4116-91ee-bd248bcf3708.png)

俯视角：

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987579508-ef75a1eb-91b8-4585-bab9-139d2c84575e.png)

初步判断场景位于美国，内华达州某主干路或次干路。

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987585662-04bda170-643b-486b-bf34-f6c931de980c.png)

场景西侧为山间平原，道路西侧南转，极远点对准视野中心，得到西侧道路方位角约为270°。

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987590522-a1ebcfdb-7bee-4261-9c71-339f711ac9ca.png)

场景东侧为山脉，道路东侧南转，构建道路、山地的中观特征。

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987607082-03b82b48-abcd-491a-b1f8-6b0c3bf1fd57.png)

考察符合特征的路段：

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987616600-12a6369e-6fa6-405e-97ff-b92a597fd2f0.png)

确定最符合特征的点位：

![](https://cdn.nlark.com/yuque/0/2026/png/52256128/1780987623593-2a32e01a-d757-458f-a1e6-e808fb7fb195.png)

## 7. 附录：一种通过防撞护栏判别道路行驶方向的方法
防撞护栏是一种很常见的道路设施，在没有其他可靠线索的情况下，可以利用防撞护栏来判别道路行驶方向。

沿道路前进方向，防撞护栏的迎撞面，总是后边一块压着前边一块。（思考：为什么呢）

**靠右行驶护栏特征（希腊）：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443509226-9e7b23a8-75c2-4ce7-9932-4145405838c7.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_20%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

**靠左行驶护栏特征（塞浦路斯）：**

![](https://cdn.nlark.com/yuque/0/2026/jpeg/34598262/1779443509633-a9b874f9-ada0-43a8-aeed-ab43a1713185.jpeg?x-oss-process=image%2Fwatermark%2Ctype_d3F5LW1pY3JvaGVp%2Csize_26%2Ctext_VHV4dW5Eb2M%3D%2Ccolor_FFFFFF%2Cshadow_50%2Ct_80%2Cg_se%2Cx_10%2Cy_10)

例外情况：陡坡急弯时，车辆撞击方向更可能是由高向低，相应的迎撞面会是高处一片压着低处一片。

